import { defineConfig, globalIgnores } from "eslint/config";
import webVitals from "eslint-config-next/core-web-vitals";
export default defineConfig([...webVitals, globalIgnores([".next/**"])]);
