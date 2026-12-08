/* The ICU's own loading state. The mount point and the readiness rule live in Sim.tsx;
   the visual design of this file is owned by another agent, so keep it small and keep the
   prop surface to `label` only. It must never fake progress: it is shown while the sim is
   not yet interactive and nothing else. */
export function SimLoading({ label = 'Preparing the bay…' }: { label?: string }) {
  return (
    <div className="sim-loading" role="status" aria-live="polite">
      <span className="sim-loading-spin" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export default SimLoading;
