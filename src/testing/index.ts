import { resolvePath } from "@typespec/compiler";
import {
  createTestLibrary,
  TypeSpecTestLibrary,
} from "@typespec/compiler/testing";
import { fileURLToPath } from "url";

export const FaasSpecTestLibrary: TypeSpecTestLibrary = createTestLibrary({
  name: "faas-spec",
  packageRoot: resolvePath(fileURLToPath(import.meta.url), "../../../../"),
});
