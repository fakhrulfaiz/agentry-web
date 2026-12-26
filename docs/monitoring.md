# Learning to monitor Agentry

This guide explains what monitoring is, using Agentry as the example. No knowledge of it is needed. Reading takes about 15 minutes; the exercises about an hour.

## Why

A program on your own screen tells you when it is broken: you see it. A program on a server does not. People see "it does not work", and you were asleep. Monitoring answers three questions:

1. **Is something wrong?** (numbers and alerts)
2. **Where is it wrong?** (traces)
3. **Why?** (logs)

## The three kinds of data

| Kind | What it is | Like | In Agentry |
| --- | --- | --- | --- |
| **Metrics** | Numbers over time | The dials of a car | Settings, Monitoring, Metrics |
| **Traces** | One request, step by step, with the time of each step | A parcel's tracking page | Settings, Monitoring, Tracing |
| **Logs** | Lines of text the program writes | A diary | Settings, Monitoring, Logs |

You use them in that order. A number jumps, a trace shows which step, the log tells the reason.

## The words

| Word | Meaning |
| --- | --- |
| **Prometheus** | Asks programs for their numbers every few seconds and keeps them. The asking is called *scraping*, the address is `/metrics` |
| **OpenTelemetry** | The common standard for traces, metrics and logs, so a program works with every tool |
| **OTLP** | How OpenTelemetry data is sent. *OTLP over HTTP* is a normal web request to an address such as `http://localhost:4318/v1/traces` |
| **Tempo**, **Jaeger**, **Langfuse** | Keep traces. Langfuse is made for AI apps |
| **Grafana** | The page that draws all of it, and sends alerts. It keeps no numbers itself; it asks Prometheus and Tempo |
| **Turn** | One message and all the work for its answer |
| **Span** | One step in a trace: a model call, a tool call |
| **p50**, **p95** | Half of the answers are faster than p50. 19 of 20 are faster than p95. An average hides the slow ones; p95 shows them |

## Three levels, take the one you need

1. **Only Settings.** Monitoring, Health and Logs. Enough for one person, in the desktop app or on a server.
2. **An outside check.** A service that opens `https://<your server>/health` every minute and writes to your phone when it fails (Uptime Kuma is free and runs in Docker). A server cannot report its own death, so do this first on any server that people depend on.
3. **Grafana.** History, graphs, traces and alerts. The rest of this guide.

## Try Grafana

You need Docker and an Agentry server. It uses about 1 GB of disk and 1 GB of memory. It is for learning: anyone who can open its port is an admin in it, so it listens on this computer only.

1. In Agentry: **Settings, Monitoring, Metrics**, turn it on, copy the token.
2. In this folder's `deploy/monitoring`:

   ```sh
   cp monitoring.env.example .env     # paste the token into it
   docker compose up -d
   ```

3. In Agentry: **Settings, Monitoring, Tracing**, turn on **Send traces** and press **Test**. The address is:
   - `http://localhost:4318/v1/traces` when Agentry runs directly on this computer,
   - `http://host.docker.internal:4318/v1/traces` when Agentry itself runs in Docker.
4. Send Agentry a message, then open <http://localhost:3400>.

Take it away again with everything it collected: `docker compose down -v`.

| Problem | Reason |
| --- | --- |
| The Agentry tile says Down, target error 403 | The API does not know the name `host.docker.internal`: set `AGENTRY_TRUSTED_HOSTS=host.docker.internal` on it |
| Target error 401 | The token is old. Turning metrics on again makes a new one: put it in `.env`, then `docker compose up -d` |
| Target error "connection refused" | On Linux without Docker Desktop a container cannot reach a server that listens on `127.0.0.1` only. Put both on one Docker network and set `AGENTRY_METRICS_ADDRESS` to the API's service name |
| Down for a minute now and then | Docker Desktop's own network pauses sometimes. The alert waits two minutes for this reason |
| In the desktop app the numbers do not work | Its port changes at each start and it answers this computer only. Health, Logs and Tracing work there |

## What to look at

For any service, four things tell most of the story. They are called the *four golden signals*:

| Signal | Question | On the dashboard |
| --- | --- | --- |
| **Traffic** | How much is it used? | Answers by result |
| **Errors** | How much of it fails? | Failed, last 24 hours |
| **Latency** | How long do people wait? | Time to finish an answer |
| **Saturation** | How full is it? | Free disk, Memory, Chats at work |

An AI agent needs three more. It can be up, fast and without errors, and still be wrong or expensive:

| Signal | Why |
| --- | --- |
| **Tokens** | They are the bill. An agent going round in circles shows here first |
| **Failed tool calls** | A few are normal: the agent reads the error and tries again. A sudden jump means a tool, a key or a sandbox broke |
| **Quality** | No number above says whether an answer is good. Read some traces every week; keep a small set of questions with known answers and ask them again after each change of model or instructions |

## Alerts

An alert should mean "a person must do something now". If you read one and do nothing, delete it: people stop reading alerts that cry wolf.

`deploy/monitoring/alerts.yaml` has five to start with: Agentry is away, many answers fail, answers are slow, the disk is nearly full, very many tokens. In Grafana they are under **Alerting, Alert rules**. To get a message, add a contact point (email, Telegram, Slack) under **Alerting**.

## Private things

- Traces have no chat text unless you turn on **Include chat text**. Then prompts, answers and tool results go to that address: use one you run yourself.
- Metrics have no names of people, chats or agents.
- Keys are masked in logs by how they look. A password that looks like a normal word is not found, so do not post a downloaded log in public.

## Exercises

1. **Find a slow step.** Ask an agent to run a command that takes 20 seconds. Open the newest trace. Which bar is the longest: the model or the tool?
2. **Break it.** In a new chat choose a model whose key is wrong and send a message. Watch *Failed, last 24 hours*, then find the reason in Settings, Monitoring, Logs.
3. **Set off an alert.** Stop Agentry for three minutes. See *AgentryIsAway* go from Pending to Firing. Why does it wait two minutes?
4. **Ask your own question.** In Grafana open **Explore**, choose Prometheus, and type `sum by (route) (increase(agentry_http_requests_total[1h]))`. Which part of the app is used most?
5. **Compare.** Ask the same question with two models. Compare time and tokens in the two traces.

## When it is a real server

- Run Grafana on another machine than Agentry, or use a hosted one. If both are on one machine, both are gone together.
- Do not open Grafana, Prometheus or `/metrics` to the internet without a sign-in in front.
- Decide how long to keep things. 14 days of logs and 30 days of numbers is a good start.
- Try a backup by restoring it once. A backup nobody restored is a hope.

All metrics, settings and rules of the API are in its [Storage, logs and monitoring](https://github.com/fakhrulfaiz/agentry-api/blob/main/docs/operations.md).
