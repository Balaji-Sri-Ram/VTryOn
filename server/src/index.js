import { createApp } from './app.js';
import { env } from './config/env.js';

const app = createApp();
app.listen(env.PORT, () => {
  console.log(`VTryOn Lab server listening on http://localhost:${env.PORT}`);
});
