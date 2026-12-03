# Monitorização no Grafana Cloud

Definições versionadas do que está em `cantolico.grafana.net`, pasta **Cantolico**.

| Ficheiro | Conteúdo |
|---|---|
| `dashboards/*.json` | 6 painéis: visão geral, segurança, pagamentos/webhooks/cron, base de dados, email, utilização |
| `alerts.json` | regras de alerta e tempos de notificação (formato resumido, não é o export do Grafana) |
| `synthetic-check.json` | verificação externa de `/api/health?strict=1` (Synthetic Monitoring) |

Os alertas vão para o ponto de contacto de email `Cantolico Alerts`. O endereço fica só no Grafana:
o repositório é público.

Depois de alterar algo na interface do Grafana, atualizar estes ficheiros no mesmo commit.
Para repor um painel: *Dashboards → New → Import* com o JSON. O histórico de versões também está no Grafana.

## De que dependem os dados

- Logs: `src/lib/logger.ts` envia para o Loki. Labels: `app`, `service`, `environment`, `level`, `category`.
  O resto está na linha (`| json`). `environment` vem de `VERCEL_ENV`; os painéis mostram só `production`.
- Pedidos da API: linhas com `request-end` (`src/lib/api/request-log.ts`). Só rotas com `withRoute`,
  e as leituras bem-sucedidas só em algumas áreas: "pedidos registados" não é o tráfego total.
- Operações (`logOperation`, `src/lib/logging-helpers.ts`): `stripe.webhook`, `clerk.webhook`,
  `cron.liturgical-sync`, `email.send`, `search`, `health.database`. As consultas usam
  `details_operation` e `details_outcome`; o teste `src/test/monitoring-events.test.ts` fixa estes nomes.
- Os painéis marcados "desde a 2.2" ficam vazios até a versão 2.2 estar em produção.
- Métricas OTLP (`src/lib/otel-metrics.ts`) não são usadas pelos painéis: em serverless chegam de forma irregular.

## Ativar depois do deploy da 2.2

1. Confirmar `CRON_SECRET` na Vercel e retomar a regra *Cron litúrgico não correu*.
2. Confirmar nos painéis que chegam eventos `email.send`, `search` e webhooks.

## Opcional (não configurado)

- Métricas do Supabase: integração *Supabase* do Grafana Cloud (a chave é introduzida no Grafana).
- Entregas, devoluções e queixas de email: precisa de um webhook do Resend na aplicação.
