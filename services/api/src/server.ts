import { app } from "./app";
import { env } from "./config/env";
import { migrate } from "./db/migrate";
import { startCollecting } from "./modules/designs";

await migrate();

app.listen(env.PORT, "0.0.0.0", () => {
  console.log(`Jain Jewellers API running on port ${env.PORT}`);
  startCollecting();
});
