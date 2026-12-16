let serverPromise: Promise<{ default: any; ensureDbReady: () => Promise<void> }> | null = null;

async function getServer() {
  if (!serverPromise) {
    serverPromise = import('../server.ts').catch((err) => {
      serverPromise = null;
      throw err;
    });
  }
  return serverPromise;
}

export default async function handler(req: any, res: any) {
  try {
    const { default: app, ensureDbReady } = await getServer();
    await Promise.race([
      ensureDbReady().catch(() => {}),
      new Promise<void>((resolve) => setTimeout(resolve, 6000)),
    ]);
    return await new Promise<void>((resolve, reject) => {
      let settled = false;
      const safetyTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve();
        }
      }, 25000);
      const done = () => {
        if (!settled) {
          settled = true;
          clearTimeout(safetyTimer);
          resolve();
        }
      };
      if (typeof res.end === 'function') {
        const origEnd = res.end.bind(res);
        res.end = (...args: any[]) => {
          const out = origEnd(...args);
          done();
          return out;
        };
      }
      res.once?.('finish', done);
      res.once?.('close', done);
      app(req, res, (err: any) => {
        if (err && !settled) {
          settled = true;
          clearTimeout(safetyTimer);
          reject(err);
        } else {
          done();
        }
      });
    });
  } catch (err: any) {
    console.error('Vercel Serverless Invocation Exception:', err);
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json');
      res.statusCode = 500;
      res.end(JSON.stringify({ error: err?.message || 'Serverless invocation error' }));
    }
  }
}
