<template>
  <div class="app">
    <header>
      <h1>{{ text.title }}</h1>
      <p>{{ text.subtitle }}</p>
    </header>

    <main v-if="config">
      <section class="input-section">
        <div class="name-row">
          <input v-model="nameInput" :placeholder="text.namePlaceholder" @keydown.enter="check" />
          <button @click="check" :disabled="loading">
            {{ loading ? text.checking : text.check }}
          </button>
        </div>

        <div class="registries">
          <label v-for="r in config.registries" :key="r.name" :title="r.description">
            <input type="checkbox" :value="r.name" v-model="selectedRegistries" />
            {{ r.name }}
          </label>
        </div>

        <div class="domains" v-if="domainsSelected">
          <input v-model="domainInput" />
        </div>
      </section>

      <section class="results" v-if="results.length > 0">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{{ text.nameHeader }}</th>
                <th v-for="reg in columns" :key="reg">{{ reg }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in results" :key="row.name">
                <td class="name">{{ row.name }}</td>
                <td
                  v-for="reg in columns"
                  :key="reg"
                  :class="`status-${getCheck(row, reg)?.status ?? 'missing'}`"
                  :title="getCheck(row, reg)?.detail ?? ''"
                >
                  {{ symbolFor(row, reg) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="legend">{{ config.legend }}</div>
      </section>
    </main>

    <div class="error" v-if="error">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import uiConfig from "../ui.config.json";

interface CheckResult {
  registry: string;
  status: string;
  detail?: string;
}

interface NameResult {
  name: string;
  checks: CheckResult[];
}

interface UiConfig {
  registries: { name: string; type: string; description: string }[];
  defaults: { registries: string[]; domains: string[] };
  listDelimiter: string;
  symbols: Record<string, string>;
  legend: string;
  missing: string;
}

const text = uiConfig.messages;
const nameSeparator = new RegExp(uiConfig.nameSeparatorPattern);

const config = ref<UiConfig | null>(null);
const nameInput = ref("");
const domainInput = ref("");
const selectedRegistries = ref<string[]>([]);
const results = ref<NameResult[]>([]);
const loading = ref(false);
const error = ref("");

function format(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

async function readJson<T>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? format(text.httpStatus, { status: res.status }));
  }
  return data as T;
}

onMounted(async () => {
  document.title = text.title;
  try {
    const cfg = await readJson<UiConfig>(await fetch(`${uiConfig.apiPrefix}/config`));
    config.value = cfg;
    selectedRegistries.value = [...cfg.defaults.registries];
    domainInput.value = cfg.defaults.domains.join(cfg.listDelimiter);
  } catch (err) {
    error.value = err instanceof Error ? err.message : text.configError;
  }
});

/** Show the TLD input when any selected registry is of the "domains" type. */
const domainsSelected = computed(() =>
  (config.value?.registries ?? []).some(
    (r) => r.type === "domains" && selectedRegistries.value.includes(r.name),
  ),
);

const columns = computed(() => [
  ...new Set(results.value.flatMap((row) => row.checks.map((c) => c.registry))),
]);

function getCheck(row: NameResult, registry: string): CheckResult | undefined {
  return row.checks.find((c) => c.registry === registry);
}

function symbolFor(row: NameResult, registry: string): string {
  const status = getCheck(row, registry)?.status;
  const cfg = config.value;
  if (!cfg) return "";
  return (status && cfg.symbols[status]) || cfg.missing;
}

async function check() {
  const cfg = config.value;
  const names = nameInput.value.trim().split(nameSeparator).filter(Boolean);
  if (!cfg || names.length === 0) return;

  loading.value = true;
  error.value = "";
  results.value = [];

  try {
    const res = await fetch(`${uiConfig.apiPrefix}/check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        names,
        registries: selectedRegistries.value,
        domains: domainInput.value
          .split(cfg.listDelimiter)
          .map((d) => d.trim())
          .filter(Boolean),
      }),
    });
    results.value = await readJson<NameResult[]>(res);
  } catch (err) {
    error.value = err instanceof Error ? err.message : text.requestFailed;
  } finally {
    loading.value = false;
  }
}
</script>
