import app, { ensureDbReady } from '../server.ts';

export default async function handler(req: any, res: any) {
  try {
    await ensureDbReady();
    return await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      res.on('finish', done);
      res.on('close', done);
      app(req, res, (err: any) => {
        if (err && !settled) {
          settled = true;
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
