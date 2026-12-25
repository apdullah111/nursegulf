/* THE APP'S ROUTES, IN ONE PLACE, because two things need the same answer: the parser that decides whether an
   address is a page, and the footer's click handler that decides whether a link may be routed client-side.
   The handler had the list written into it by hand, which goes stale the first time a route is added and
   fails toward the not-found screen - which is exactly what happened to /drugs/. One list, two readers. */
export const ROUTE_NAMES = new Set([
  'home', 'learn', 'practice', 'cases', 'mock', 'progress', 'mistakes', 'pathways', 'pathway', 'plan',
  'jobs', 'cv', 'scholarships', 'documents', 'books', 'courses', 'events', 'diplomas', 'credits', 'sim', 'results', 'exam', 'interview', 'ready',
]);
