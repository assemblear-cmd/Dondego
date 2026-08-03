// Header the middleware stamps the current URL onto. Server Components read it
// to build accurate login redirects. Kept out of middleware.ts so the edge
// bundle is never pulled into the server-component graph.
export const PATHNAME_HEADER = 'x-pathname';
