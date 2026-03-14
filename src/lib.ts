import { createTypeSpecLibrary, paramMessage } from "@typespec/compiler";

export const $lib = createTypeSpecLibrary({
  name: "faas-spec",
  diagnostics: {
    "event-before-route": {
      severity: "error",
      messages: {
        default:
          "@route decorator is either missing or defined before the @event decorator, which is not allowed.",
      },
    },
    "invalid-route-path": {
      severity: "error",
      messages: {
        default: paramMessage`@route(path) must start with "${"expected"}", but received "${"actual"}".`,
      },
    },
    "invalid-operation-name": {
      severity: "error",
      messages: {
        default: paramMessage`Operation name must start with "${"expected"}", but received "${"actual"}".`,
      },
    },
    "schedule-requires-cron-or-rate": {
      severity: "error",
      messages: {
        default:
          "@schedule decorator requires one of @cron or @rate decorator.",
      },
    },
    "invalid-rate-unit": {
      severity: "error",
      messages: {
        default: paramMessage`Rate unit must be one of "${"expected"}", but received "${"actual"}".`,
      },
    },
  },
  state: {
    cronExpressions: {
      description: "Cron expressions for @schedule",
    },
    rateString: {
      description: "Rate string like 1m, 1h, 1d, etc. for @schedule",
    },
  },
});

export const {
  reportDiagnostic,
  createDiagnostic,
  stateKeys: StateKeys,
} = $lib;
