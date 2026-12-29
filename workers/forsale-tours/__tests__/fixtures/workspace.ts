// Local browser QA fixture. This config is never used by the deployment command.
export default {
  async fetch(request: Request) {
    const path = new URL(request.url).pathname;
    const user = {
      id: "local-qa-agent",
      name: "Local QA Agent",
      email: "qa@example.com",
      role: "salesperson",
      tenant_id: "tenant_primeamerica",
    };
    if (path === "/api/auth/login")
      return Response.json(
        { data: { user } },
        { headers: { "Set-Cookie": "re_session=local-qa; HttpOnly; Path=/" } },
      );
    if (request.headers.get("cookie")?.includes("re_session=local-qa"))
      return Response.json({ data: { user } });
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  },
};
