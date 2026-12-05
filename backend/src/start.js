import app from "./app.js";
import { config } from "./config.js";

const { port } = config();
app.listen(port, "127.0.0.1", () => console.info("InteriorCalculator API listening on port " + port));
