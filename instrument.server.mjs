if (process.env.SENTRY_DSN) {
  const [Sentry, { nodeProfilingIntegration }] = await Promise.all([
    import("@sentry/react-router"),
    import("@sentry/profiling-node"),
  ]);
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    integrations: [nodeProfilingIntegration()],
    tracesSampleRate: 0.1,
    profilesSampleRate: 0.1,
  });
}
