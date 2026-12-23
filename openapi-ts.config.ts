import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
  input: "./openapi/openapi.json",
  output: {
    path: "./src/generated",
    postProcess: [],
  },
  plugins: [
    "@hey-api/typescript",
    {
      name: "@hey-api/client-fetch",
    },
    {
      name: "@hey-api/sdk",
      auth: true,
    },
  ],
});
