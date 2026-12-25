import json, os, shutil, subprocess, time, urllib.request, base64
import websocket
CHROME = '/usr/bin/google-chrome'

def say(*a):
    print(*a, flush=True)

class Drv:
    def __init__(self, base, w=390, h=844, port=9222, prof=None, dpr=2, keep=False):
        self.base = base.rstrip('/')
        self.w, self.h = w, h
        self.prof = prof or '/tmp/mo/prof-default'
        if not keep:
            shutil.rmtree(self.prof, ignore_errors=True)
        os.makedirs(self.prof, exist_ok=True)
        args = [CHROME, '--headless=new', '--remote-debugging-port=%d' % port,
                '--user-data-dir=%s' % self.prof, '--no-first-run', '--no-default-browser-check',
                '--disable-gpu', '--hide-scrollbars', '--disable-dev-shm-usage',
                '--window-size=%d,%d' % (w, h), '--force-device-scale-factor=%s' % dpr, 'about:blank']
        self.proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        ws_url = None
        for _ in range(120):
            try:
                tabs = json.load(urllib.request.urlopen('http://127.0.0.1:%d/json' % port, timeout=1))
                pages = [t for t in tabs if t.get('type') == 'page']
                if pages:
                    ws_url = pages[0]['webSocketDebuggerUrl']; break
            except Exception:
                pass
            time.sleep(0.15)
        if not ws_url:
            raise RuntimeError('no chrome page target')
        self.ws = websocket.create_connection(ws_url, timeout=40)
        self.i = 0
        self.events = []
        self.cmd('Page.enable'); self.cmd('Runtime.enable'); self.cmd('Network.enable')
        self.cmd('Emulation.setDeviceMetricsOverride',
                 {'width': w, 'height': h, 'deviceScaleFactor': dpr, 'mobile': True})
        self.cmd('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 5})
        self.cmd('Emulation.setFocusEmulationEnabled', {'enabled': True})
        self.cmd('Page.bringToFront')
        self.ev("window.__errs=[];window.addEventListener('error',e=>window.__errs.push(String(e.message||e)));(function(){const ce=console.error;console.error=function(){try{window.__errs.push([...arguments].map(String).join(' '))}catch(_){};return ce.apply(console,arguments)}})()")

    def cmd(self, method, params=None):
        self.i += 1
        mid = self.i
        self.ws.send(json.dumps({'id': mid, 'method': method, 'params': params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get('id') == mid:
                if 'error' in msg:
                    raise RuntimeError('%s: %s' % (method, msg['error']))
                return msg.get('result', {})
            self._evt(msg)

    def _evt(self, msg):
        m = msg.get('method')
        p = msg.get('params') or {}
        if m == 'Network.loadingFailed':
            self.events.append({'k': 'fail', 'url': p.get('url'), 'err': p.get('errorText')})
        elif m == 'Network.responseReceived':
            r = p.get('response') or {}
            self.events.append({'k': 'res', 'status': r.get('status'), 'url': r.get('url')})

    def drain(self, t=0.3):
        end = time.time() + t
        self.ws.settimeout(0.1)
        try:
            while time.time() < end:
                try:
                    self._evt(json.loads(self.ws.recv()))
                except Exception:
                    break
        finally:
            self.ws.settimeout(40)

    def ev(self, expr):
        r = self.cmd('Runtime.evaluate', {'expression': expr, 'returnByValue': True,
                                          'awaitPromise': True})
        res = r.get('result', {})
        if r.get('exceptionDetails'):
            return None
        return res.get('value')

    def nav(self, path='/', wait=5, cb=True):
        url = self.base + path
        if cb:
            url += ('&' if '?' in url else '?') + 'cb=%d' % int(time.time() * 1000)
        self.cmd('Page.navigate', {'url': url})
        time.sleep(wait)

    def reload(self, wait=5):
        self.cmd('Page.reload', {'ignoreCache': True})
        time.sleep(wait)

    def text(self):
        return self.ev('document.body.innerText') or ''

    def tap(self, x, y, wait=0.9):
        for t in ('mousePressed', 'mouseReleased'):
            self.cmd('Input.dispatchMouseEvent', {'type': t, 'x': x, 'y': y,
                                                  'button': 'left', 'clickCount': 1})
            time.sleep(0.02)
        time.sleep(wait)

    def tap_center(self, wait=3):
        self.tap(self.w / 2.0, self.h / 2.0, wait)

    def rect(self, js):
        r = self.ev("""(function(){const e=(%s);if(!e)return null;const b=e.getBoundingClientRect();
        return {x:b.x+b.width/2,y:b.y+b.height/2,w:b.width,h:b.height,t:(e.textContent||'').trim().slice(0,60)}})()""" % js)
        return r

    def tap_js(self, js, wait=1.0):
        r = self.rect(js)
        if not r:
            return None
        self.tap(r['x'], r['y'], wait)
        return r

    def tap_text(self, needle, tag='button,a,div,span,li', wait=1.0, exact=False):
        cmp = "=== " if exact else ".includes("
        js = """[...document.querySelectorAll('%s')].find(e=>{const t=(e.textContent||'').trim();
        return %s} )""" % (tag, ("t===%s" % json.dumps(needle)) if exact else ("t.includes(%s)" % json.dumps(needle)))
        return self.tap_js(js, wait)

    def shot(self, path):
        r = self.cmd('Page.captureScreenshot', {'format': 'png', 'captureBeyondViewport': False})
        open(path, 'wb').write(base64.b64decode(r['data']))
        return path

    def net(self, since=0):
        return self.events[since:]

    def throttle(self, kbps=400, lat=150):
        self.cmd('Network.emulateNetworkConditions', {'offline': False,
                 'latency': lat, 'downloadThroughput': int(kbps * 1024 / 8),
                 'uploadThroughput': int(kbps * 1024 / 8)})
        self.cmd('Emulation.setCPUThrottlingRate', {'rate': 4})

    def unthrottle(self):
        self.cmd('Network.emulateNetworkConditions', {'offline': False, 'latency': 0,
                 'downloadThroughput': -1, 'uploadThroughput': -1})
        self.cmd('Emulation.setCPUThrottlingRate', {'rate': 1})

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        try:
            self.proc.terminate(); self.proc.wait(timeout=5)
        except Exception:
            try: self.proc.kill()
            except Exception: pass
