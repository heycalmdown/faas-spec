import "../dist/src/decorators.js";

namespace FaasSuite.FaasSpec;

using TypeSpec.Reflection;

model CronExpression {
  day?: string;
  hour?: string;
  minute?: string;
  month?: string;
  weekDay?: string;
  year?: string;
}

@pattern(
  "^[0-9]+[mhd]$",
  "Must be a string with a number followed by 'm', 'h', or 'd'"
)
scalar DurationString extends string;

extern dec event(target: Operation, type: valueof string);
extern dec schedule(target: Operation);
extern dec cron(target: Operation, cronExpression: valueof CronExpression);
extern dec rate(target: Operation, rateString: valueof DurationString);
extern dec lang(target: Operation, writtenLanguage: valueof "go" | "node");
