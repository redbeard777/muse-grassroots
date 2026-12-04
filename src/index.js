export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === '/api/health') {
      return Response.json({ status: 'ok', service: 'muse-grassroots' });
    }
    return env.ASSETS.fetch(request);
  }
};
