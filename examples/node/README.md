# Regression report

Compares two groups of runs, such as two models or two versions of an agent, writes the figures as SVG, and exits with status 1 when a failure pattern becomes more common in the second group. Drop it into CI next to your evaluation run.

```bash
cd ../../js && npm install && npm run build
cd ../examples/node && npm install && npm run report
```

The example compares GPT-4o and Claude 3.5 Sonnet on the same 400 [τ-bench](https://github.com/sierra-research/tau-bench) conversations, and fails: Claude 3.5 Sonnet hands the customer over to a person in 31% of its runs, GPT-4o in 24%.

`mapping.json` is the `trace` mapping of your records, with a `group` of two values in the order to compare. The checks are grammar queries in `report.ts`; edit them to match your agent.
