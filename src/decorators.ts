import type {
  DecoratorContext,
  ObjectValue,
  Operation,
  StringLiteral,
} from "@typespec/compiler";
import { $lib, getRoutePath, setRoute } from "@typespec/http";
import { pascalCase, kebabCase } from "change-case";

import { reportDiagnostic, StateKeys } from "./lib.js";

export const namespace = "FaasSuite.FaasSpec";

function $event(
  context: DecoratorContext,
  target: Operation,
  eventType: StringLiteral | string,
) {
  let typeName: string;
  if (typeof eventType === "string") {
    typeName = eventType;
  } else {
    typeName = eventType.value;
  }
  const kebab = kebabCase(target.name);
  if (!target.name.startsWith(`On${pascalCase(typeName)}`)) {
    const firstTwoTerms = kebab
      .split("-")
      .slice(0, 2)
      .map((i) => pascalCase(i))
      .join("");
    reportDiagnostic(context.program, {
      code: "invalid-operation-name",
      target: target,
      format: {
        expected: `On${pascalCase(typeName)}`,
        actual: firstTwoTerms,
      },
    });
    return;
  }
  if (!getRoutePath(context.program, target)) {
    const path = kebab.split("-").slice(2).join("-");
    setRoute(context, target, {
      path: `/events/${typeName}/${path}`,
      shared: false,
    });
  }
  const state = context.program.stateMap($lib.stateKeys.routes);
  const route: string = state.get(target);
  if (!route) {
    reportDiagnostic(context.program, {
      code: "event-before-route",
      target: context.decoratorTarget,
    });
    return;
  }
  if (!route.startsWith(`/events/${typeName}`)) {
    reportDiagnostic(context.program, {
      code: "invalid-route-path",
      target: context.decoratorTarget,
      format: {
        expected: `/events/${typeName}`,
        actual: route.split("/").slice(0, 3).join("/"),
      },
    });
    return;
  }
}

const cronKey = StateKeys.cronExpressions;
const rateKey = StateKeys.rateString;
function $schedule(context: DecoratorContext, target: Operation) {
  const kebab = kebabCase(target.name);
  if (!target.name.startsWith(`OnSchedule`)) {
    const firstTwoTerms = kebab
      .split("-")
      .slice(0, 2)
      .map((i) => pascalCase(i))
      .join("");
    reportDiagnostic(context.program, {
      code: "invalid-operation-name",
      target: target,
      format: {
        expected: `OnSchedule`,
        actual: firstTwoTerms,
      },
    });
    return;
  }
  if (!getRoutePath(context.program, target)) {
    const path = kebab.split("-").slice(2).join("-");
    setRoute(context, target, { path: `/schedule/${path}`, shared: false });
  }
  const cron = context.program.stateMap(cronKey)?.get(target);
  const rate = context.program.stateMap(rateKey)?.get(target);
  if ((!cron && !rate) || (cron && rate)) {
    reportDiagnostic(context.program, {
      code: "schedule-requires-cron-or-rate",
      target: context.decoratorTarget,
    });
  }
}

function $cron(
  context: DecoratorContext,
  target: Operation,
  cronExpression: ObjectValue,
) {
  context.program.stateMap(cronKey).set(target, cronExpression);
}

function $rate(
  context: DecoratorContext,
  target: Operation,
  rateString: StringLiteral | string,
) {
  let rate: string;
  if (typeof rateString === "string") {
    rate = rateString;
  } else {
    rate = rateString.value;
  }
  context.program.stateMap(rateKey).set(target, rate);
}

function $lang(
  context: DecoratorContext,
  target: Operation,
  writtenLanguage: string,
) {}

export const $decorators = {
  "FaasSuite.FaasSpec": {
    event: $event,
    schedule: $schedule,
    cron: $cron,
    rate: $rate,
    lang: $lang,
  },
};
