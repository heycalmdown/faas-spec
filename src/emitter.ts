import {
  CodeTypeEmitter,
  Context,
  EmittedSourceFile,
  EmitterOutput,
  SourceFile,
  code,
  createAssetEmitter,
} from "@typespec/asset-emitter";
import {
  DecoratorApplication,
  EmitContext,
  Operation,
  Program,
  Interface,
  Namespace,
} from "@typespec/compiler";
import { getRoutePath } from "@typespec/http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "url";
import * as prettier from "prettier";
import { StateKeys } from "./lib.js";

export async function $onEmit(context: EmitContext) {
  if (context.program.compilerOptions.noEmit) {
    return;
  }
  const emitter = createAssetEmitter(context.program, FaasSpecEmitter, context);

  emitter.emitProgram();
  await emitter.writeOutput();
}

class FaasSpecEmitter extends CodeTypeEmitter {
  globalScope: any;
  program: Program | undefined;

  programContext(program: Program): Context {
    this.program = program;
    const sourceFile = this.emitter.createSourceFile("faas-spec.ts");
    return {
      scope: sourceFile.globalScope,
    };
  }

  async sourceFile(sourceFile: SourceFile<string>): Promise<EmittedSourceFile> {
    const emittedSourceFile: EmittedSourceFile = {
      path: sourceFile.path,
      contents: "",
    };

    const template = readFileSync(
      join(fileURLToPath(import.meta.url), "/../../../src/template.ts"),
      "utf-8",
    );
    const [head, _, tail] = template.split("// ---");
    emittedSourceFile.contents += head;

    for (const [importPath, typeNames] of sourceFile.imports) {
      emittedSourceFile.contents += `import {${typeNames.join(",")}} from "${importPath}";\n`;
    }

    for (const decl of sourceFile.globalScope.declarations) {
      emittedSourceFile.contents += decl.value + "\n";
    }
    emittedSourceFile.contents += tail;

    emittedSourceFile.contents = await prettier.format(
      emittedSourceFile.contents,
      {
        singleQuote: true,
        printWidth: 160,
        semi: false,
        parser: "typescript",
      },
    );
    return emittedSourceFile;
  }

  operationDeclaration(
    operation: Operation,
    name: string,
  ): EmitterOutput<string> {
    if (!this.program) return "";

    const current = operation.decorators;
    const event = getEventDecorator(current);
    const eventType = event ? getEventType(event) : "";
    const schedule = getScheduleDecorator(current);
    const type = event ? "event" : schedule ? "schedule" : "api";
    const writtenLang = getWrittenLang(current);
    const method = getMethod(current);
    const shorterPath = getCurrentPath(this.program, operation);
    const parentPath = getCurrentPath(this.program, operation.namespace);
    const fullPath = trim(`${parentPath}/${shorterPath}`);
    const urls = generateComment(type, method, fullPath);
    const spec = generateSpec(
      this.program,
      operation,
      type,
      name,
      method,
      shorterPath,
      eventType,
      writtenLang,
    );

    return this.emitter.result.declaration(
      name,
      code`
      ${urls}
      ${spec}`,
    );
  }
}

function getCurrentPath(
  program: Program,
  operation?: Operation | Interface | Namespace,
): string {
  if (!operation) return "";

  const path = getRoutePath(program, operation);
  if (path) {
    return path.path;
  }
  const pathFromDecorator = getRoute(operation.decorators);
  if (pathFromDecorator) {
    return pathFromDecorator;
  }
  return "";
}

function kebabCase(name: string) {
  return name
    .replace(/([A-Z])/g, "-$1")
    .toLowerCase()
    .slice(1);
}

function getScheduleDecorator(decorators: DecoratorApplication[]) {
  return decorators.find((d) => d.definition?.name === "@schedule");
}

function getEventDecorator(decorators: DecoratorApplication[]) {
  return decorators.find((d) => d.definition?.name === "@event");
}

function getWrittenLang(decorators: DecoratorApplication[]): "node" | "go" {
  const langDecorator = decorators.find((d) => d.definition?.name === "@lang");
  if (!langDecorator) return "node";
  return (
    (langDecorator.args?.[0].jsValue?.toString() === "go" && "go") || "node"
  );
}

function getEventType(decorator: DecoratorApplication) {
  return decorator.args?.[0].jsValue?.toString() || "";
}

function generateComment(
  type: "api" | "event" | "schedule",
  method: string,
  url: string,
) {
  if (type === "api") {
    return generateAPIComment(method, url);
  } else if (type === "event") {
    return generateEventComment(url);
  } else if (type === "schedule") {
    return generateScheduleComment(url);
  }
  return "// unknown";
}

function generateAPIComment(method: string, url: string) {
  return comment(`${method} /${url}`);
}

function generateEventComment(url: string) {
  const [service, _rest] = url.split("/");
  const [eventType, queueName] = url.split("/events/")[1].split("/");
  return comment(`EVENT(${eventType}) - faas-${service}-${queueName}`);
}

function generateScheduleComment(url: string) {
  const scheduleName = url.split("/schedule/")[1];
  return comment(`SCHEDULE - ${scheduleName}`);
}

function generateSpec(
  program: Program,
  operation: Operation,
  type: "api" | "event" | "schedule",
  name: string,
  method: string,
  shorterPath: string,
  eventType: string,
  writtenLang: "node" | "go",
) {
  const fileName = generateEntryName(name, writtenLang);
  if (type === "api") {
    return generateAPISpec(name, method, shorterPath, fileName, writtenLang);
  } else if (type === "event") {
    if (eventType === "sqs") {
      return generateSqsSpec(name, fileName);
    }
    return generateAPISpec(name, method, shorterPath, fileName);
  } else if (type === "schedule") {
    const cronExpressions = program
      .stateMap(StateKeys.cronExpressions)
      .get(operation) as any | undefined;
    const rateString = program.stateMap(StateKeys.rateString).get(operation) as
      | any
      | undefined;
    return generateScheduleSpec(name, cronExpressions, rateString);
  }
  return "/* unknown spec */";
}

function generateEntryName(name: string, writtenLang: "node" | "go") {
  if (writtenLang === "node") {
    return `${kebabCase(name)}.ts`;
  }
  return `${kebabCase(name)}`;
}

function generateAPISpec(
  name: string,
  method: string,
  shorterPath: string,
  fileName: string,
  writtenLang: "node" | "go" = "node",
) {
  return `export const ${name} = defineSpec('${name}', '${fileName}', '${method.toLowerCase()}', '${shorterPath}', '${writtenLang}')`;
}

function generateSqsSpec(name: string, fileName: string) {
  const queueName = fileName.split(".")[0].replace("on-sqs-", "");
  return `export const ${name} = defineSqsSpec('${name}', '${fileName}', '${queueName}')`;
}

function generateScheduleSpec(
  name: string,
  cronExpression: any,
  rateString: any,
) {
  const fileName = `${kebabCase(name)}.ts`;

  if (cronExpression) {
    return `export const ${name} = defineScheduleSpec('${name}', '${fileName}', Schedule.cron(${buildCronOptions(cronExpression)}))`;
  } else if (rateString) {
    return `export const ${name} = defineScheduleSpec('${name}', '${fileName}', Schedule.rate(${buildRateOptions(rateString)}))`;
  }
  return `'${cronExpression || rateString}' /* unknown schedule */`;
}

function buildCronOptions(cronExpressions: any): string {
  const { minute, hour, day, month, weekDay, year } = cronExpressions;
  return JSON.stringify({ minute, hour, day, month, weekDay, year });
}

function buildRateOptions(rateString: any): string {
  const amount = rateString.slice(0, -1);
  const unit = rateString.slice(-1);
  if (unit === "m") {
    return `Duration.minutes(${parseInt(amount, 10)})`;
  } else if (unit === "h") {
    return `Duration.hours(${parseInt(amount, 10)})`;
  } else if (unit === "d") {
    return `Duration.days(${parseInt(amount, 10)})`;
  }
  return `'${rateString}' /* unknown rate */`;
}

function getMethod(decorators: DecoratorApplication[]) {
  const methodDecorator = decorators.find((d) =>
    ["@post", "@put", "@get", "@delete", "@patch"].includes(
      d.definition?.name || "",
    ),
  );
  const methodName = methodDecorator?.definition?.name || "";
  const method = methodName.slice(1).toUpperCase();
  if (method === "DELETE") {
    return "DEL";
  }
  return method;
}

function trim(url: string) {
  return url.split("/").filter(Boolean).join("/");
}

function comment(content: string) {
  return `// ${content}`;
}

function getRoute(decorators: DecoratorApplication[] | undefined) {
  return getDecoratorStringValue(
    decorators?.find((d) => d.definition?.name === "@route"),
  );
}

function getDecoratorStringValue(decorator: DecoratorApplication | undefined) {
  return decorator?.args?.[0].jsValue?.toString() || "";
}
