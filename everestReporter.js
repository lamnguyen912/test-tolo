// Everest reporter for Playwright. Prints where the html report is, a deep
// link for every failed test and its trace, writes .everest/playwright/last-run.json
// for the VS Code extension and opens the report in the browser when wanted.
// Shipped by the Everest extension next to playwright.config.js.

'use strict';

const { spawn } = require('child_process');
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const REPORT_ROUTE = '/playwright-report/';
const DEFAULT_PORT = '4777';
const CLOUD_MARKER = '/tmp/rep/.everest/everestconfig.json';
const PROXY_REGISTRY = path.join('.everest', 'reverse_proxy.json');
// the Gauge runner's own artefacts (failure DOMs, recordings); nothing else clears it
const GAUGE_REPORT_DIR = path.join('.everest', 'reportDir');
const MECHANICS_TIP_THRESHOLD = 200;
const OPEN_POLICIES = ['always', 'failure', 'never'];
const DEFAULT_OPEN_POLICY = 'always';
const DISK_HINT_BYTES = 500 * 1024 * 1024;

// Set by the Everest extension on the runs it starts, read from process.env only:
//   EVEREST_REPORT_OPENER=extension  it opens the report itself (works remotely too)
//   EVEREST_REPORT_URL               where it serves the report
//   EVEREST_RUN_TOKEN                echoed into last-run.json so it finds its own run

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

// e2e-foundation's globalSetup loads .vscode/.e2e*.env into process.env
// before any reporter's onEnd, so the env is all we need to read
function proxyPort(env) {
  const host = env.APPSERVER_HOST || '';
  const match = /^https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)/.exec(host);
  return match ? match[1] : DEFAULT_PORT;
}

// the extension says where it serves the report; otherwise its proxy registry,
// then APPSERVER_HOST, then the default port
function reportUrl(rootDir, env) {
  if (env.EVEREST_REPORT_URL) {
    return env.EVEREST_REPORT_URL.replace(/\/*$/, '/');
  }
  const registry = readJson(path.join(rootDir, PROXY_REGISTRY));
  const base = registry && (registry.externalUrl || registry.url);
  if (typeof base === 'string' && base) {
    return `${base.replace(/\/+$/, '')}${REPORT_ROUTE}`;
  }
  return `http://localhost:${proxyPort(env)}${REPORT_ROUTE}`;
}

function openPolicy(env) {
  const raw = (env.E2E_OPEN_REPORT || DEFAULT_OPEN_POLICY).toLowerCase();
  return OPEN_POLICIES.includes(raw) ? raw : DEFAULT_OPEN_POLICY;
}

// no browser to open here: CI, an ssh/container remote, a display-less linux,
// or the cloud dev platform
function noLocalBrowser(env, platform, cloudMarker = CLOUD_MARKER) {
  if (env.CI) return 'CI';
  if (env.SSH_CONNECTION || env.SSH_CLIENT) return 'ssh';
  if (env.REMOTE_CONTAINERS || env.CODESPACES) return 'container';
  if (platform === 'linux' && !env.DISPLAY && !env.WAYLAND_DISPLAY) {
    return 'no display';
  }
  if (fs.existsSync(cloudMarker)) return 'cloud';
  return undefined;
}

function sha1OfFile(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha1');
    fs.createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}

// the html reporter's outputFolder, resolved like Playwright does
function htmlReportDir(config, env) {
  const configDir = config.configFile
    ? path.dirname(config.configFile)
    : config.rootDir;
  for (const entry of config.reporter || []) {
    const [name, options] = Array.isArray(entry) ? entry : [entry];
    if (name !== 'html') continue;
    // the env vars win over the option, like in Playwright's html reporter
    const folder =
      env.PLAYWRIGHT_HTML_OUTPUT_DIR ||
      env.PLAYWRIGHT_HTML_REPORT ||
      (options && options.outputFolder) ||
      'playwright-report';
    return path.resolve(configDir, folder);
  }
  return undefined;
}

function classify(test) {
  // never reached a worker: the run was interrupted or died before it
  if (test.results.length === 0) return 'didNotRun';
  if (test.results.some((r) => r.status === 'interrupted'))
    return 'interrupted';
  const outcome = test.outcome();
  if (outcome === 'skipped') return 'skipped';
  if (outcome === 'flaky') return 'flaky';
  if (outcome === 'expected') return 'passed';
  const last = test.results[test.results.length - 1];
  return last.status === 'timedOut' ? 'timedOut' : 'failed';
}

async function folderSize(dir) {
  let total = 0;
  const pending = [dir];
  while (pending.length) {
    const current = pending.pop();
    let entries;
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        pending.push(full);
      } else if (entry.isFile()) {
        try {
          total += (await fs.promises.stat(full)).size;
        } catch {
          // gone in the meantime
        }
      }
    }
  }
  return total;
}

function formatBytes(bytes) {
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

function formatDuration(ms) {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
}

function summaryLine(counts, durationMs) {
  const parts = [`${counts.passed} passed`];
  if (counts.failed) parts.push(`${counts.failed} failed`);
  if (counts.timedOut) parts.push(`${counts.timedOut} timed out`);
  if (counts.flaky) parts.push(`${counts.flaky} flaky`);
  if (counts.skipped) parts.push(`${counts.skipped} skipped`);
  if (counts.interrupted) parts.push(`${counts.interrupted} interrupted`);
  if (counts.didNotRun) parts.push(`${counts.didNotRun} did not run`);
  return `${parts.join(' · ')}  (${formatDuration(durationMs)})`;
}

function openInBrowser(url, platform = process.platform, spawnFn = spawn) {
  const [command, args] =
    platform === 'darwin'
      ? ['open', [url]]
      : platform === 'win32'
        ? // no cmd.exe in between: nothing to quote, no console window
          ['rundll32', ['url.dll,FileProtocolHandler', url]]
        : ['xdg-open', [url]];
  const child = spawnFn(command, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.on('error', () => {});
  child.unref();
  return { command, args };
}

const toPosix = (p) => p.split(path.sep).join('/');

// The Playwright UI and the Playwright extension run the tests in a test
// server. Newer Playwright versions no longer tell a reporter about that, so
// look at how the process was started.
function isTestServerProcess(argv) {
  return argv.some(
    (arg) => arg === 'test-server' || arg === '--ui' || arg.startsWith('--ui=')
  );
}

class EverestReporter {
  constructor(options = {}) {
    this.options = options;
    this.env = options.env || process.env;
    this.platform = options.platform || process.platform;
    this.out = options.out || ((text) => process.stdout.write(text));
    this.open = options.open || openInBrowser;
    this.cloudMarker = options.cloudMarker || CLOUD_MARKER;
    this.isTestServer =
      !!options._isTestServer ||
      isTestServerProcess(options.argv || process.argv);
    this.suite = undefined;
  }

  printsToStdio() {
    return true;
  }

  onBegin(config, suite) {
    this.config = config;
    this.suite = suite;
    this.rootDir = config.rootDir;
    this.mechanicsSteps = 0;
    if (this.options._mode !== 'list') {
      // once per run, like Playwright does for test-results
      fs.rmSync(path.join(this.rootDir, GAUGE_REPORT_DIR), {
        recursive: true,
        force: true,
      });
    }
    this.htmlDir = htmlReportDir(config, this.env);
    // the extension watches this folder and serves html-report from it, whatever
    // the html reporter is told to write to
    this.outputDir = path.join(this.rootDir, '.everest', 'playwright');
    this.reportServed =
      !!this.htmlDir &&
      path.resolve(this.htmlDir) ===
        path.resolve(this.outputDir, 'html-report');
    this.testResultsDirs = [
      ...new Set(
        (config.projects || []).map((p) => p.outputDir).filter(Boolean)
      ),
    ];
    if (this.options._mode !== 'list') this.markRunning();
  }

  // tells the status bar a run is in progress; last-run.json still holds the previous one
  markRunning() {
    try {
      fs.mkdirSync(this.outputDir, { recursive: true });
      fs.writeFileSync(
        path.join(this.outputDir, 'running.json'),
        JSON.stringify({
          pid: process.pid,
          startedAt: new Date().toISOString(),
          runToken: this.env.EVEREST_RUN_TOKEN,
        })
      );
    } catch {
      // only the status bar misses it
    }
  }

  // every Playwright call is a step; the Gauge narrative is test.step/hook
  onStepBegin(_test, _result, step) {
    if (step.category !== 'test.step' && step.category !== 'hook') {
      this.mechanicsSteps++;
    }
  }

  // sizes of what a run leaves behind; UI mode never clears test-results
  async diskUsage() {
    const folders = [
      ...this.testResultsDirs,
      ...(this.htmlDir ? [this.htmlDir] : []),
      path.join(this.rootDir, GAUGE_REPORT_DIR),
    ];
    const usage = [];
    for (const folder of folders) {
      usage.push({ folder, bytes: await folderSize(folder) });
    }
    return usage;
  }

  async describeFailure(test, reportUrl) {
    const last = test.results[test.results.length - 1];
    const trace = last.attachments
      .filter((a) => a.name === 'trace' && a.path)
      .pop();
    let traceLink;
    if (trace && this.reportServed) {
      try {
        // the html reporter stores attachments as data/<sha1 of the bytes><ext>
        const sha1 = await sha1OfFile(trace.path);
        const zip = `${reportUrl}data/${sha1}${path.extname(trace.path)}`;
        traceLink = `${reportUrl}trace/index.html?trace=${zip}`;
      } catch {
        traceLink = undefined;
      }
    }
    // a Gauge spec runs through the wrapper, whose test() lives in the runner;
    // the spec file is what the reader wants to see
    const titlePath = test.titlePath();
    const viaGaugeWrapper =
      this.env.E2E_SPEC_FILE &&
      String(titlePath[2] || '').endsWith('gaugeWrapper.spec.e2e.ts');
    const file = viaGaugeWrapper
      ? this.env.E2E_SPEC_FILE
      : `${toPosix(path.relative(this.rootDir, test.location.file))}:${test.location.line}`;
    return {
      title: titlePath.slice(3).join(' › ') || test.title,
      file,
      status: last.status,
      reportLink: this.reportServed
        ? `${reportUrl}#?testId=${test.id}`
        : undefined,
      traceLink,
    };
  }

  async onEnd(result) {
    // `playwright test --list` instantiates reporters too; nothing ran
    if (this.options._mode === 'list') return;

    const tests = this.suite ? this.suite.allTests() : [];
    const counts = {
      passed: 0,
      failed: 0,
      timedOut: 0,
      flaky: 0,
      skipped: 0,
      interrupted: 0,
      didNotRun: 0,
    };
    const url = reportUrl(this.rootDir, this.env);
    const failures = [];
    for (const test of tests) {
      const kind = classify(test);
      counts[kind]++;
      if (kind === 'failed' || kind === 'timedOut') {
        failures.push(await this.describeFailure(test, url));
      }
    }

    const reportWritten =
      this.reportServed && fs.existsSync(path.join(this.htmlDir, 'index.html'));
    const policy = openPolicy(this.env);
    const failed = result.status === 'failed' || result.status === 'timedout';
    const shouldOpen =
      reportWritten &&
      tests.length > 0 &&
      (policy === 'always' || (policy === 'failure' && failed));

    let openedBy = 'none';
    let blocker;
    // the Playwright UI and extension show results themselves
    if (shouldOpen && !this.isTestServer) {
      if (this.env.EVEREST_REPORT_OPENER === 'extension') {
        openedBy = 'extension';
      } else {
        blocker = noLocalBrowser(this.env, this.platform, this.cloudMarker);
        if (!blocker) openedBy = 'reporter';
      }
    }

    const lastRun = {
      finishedAt: new Date().toISOString(),
      mechanicsSteps: this.mechanicsSteps,
      runToken: this.env.EVEREST_RUN_TOKEN,
      testServer: this.isTestServer,
      status: result.status,
      durationMs: result.duration,
      counts,
      total: tests.length,
      specFile: this.env.E2E_SPEC_FILE,
      reportUrl: reportWritten ? url : undefined,
      openPolicy: policy,
      shouldOpen,
      openedBy,
      failures,
      disk: await this.diskUsage(),
    };
    this.writeLastRun(lastRun);
    fs.rmSync(path.join(this.outputDir, 'running.json'), { force: true });
    // printed in onExit, after Playwright's own "To open last HTML report"
    // hint, so this block is the last thing in the terminal
    this.pending = { lastRun, blocker, url, openedBy };
  }

  async onExit() {
    if (!this.pending) return;
    const { lastRun, blocker, url, openedBy } = this.pending;
    this.pending = undefined;
    this.print(lastRun, blocker);
    if (openedBy === 'reporter') this.open(url, this.platform);
  }

  writeLastRun(lastRun) {
    try {
      fs.mkdirSync(this.outputDir, { recursive: true });
      fs.writeFileSync(
        path.join(this.outputDir, 'last-run.json'),
        JSON.stringify(lastRun, null, 2)
      );
    } catch {
      // the summary on stdout is still there
    }
  }

  print(lastRun, blocker) {
    const lines = ['', '-'.repeat(63), '📊 Playwright report'];
    lines.push(`   ${summaryLine(lastRun.counts, lastRun.durationMs)}`);
    if (lastRun.specFile) lines.push(`   spec    ${lastRun.specFile}`);
    if (lastRun.reportUrl) {
      lines.push(`   report  ${lastRun.reportUrl}`);
    } else if (!this.htmlDir) {
      lines.push('   (no html reporter configured, so no report to open)');
    } else if (!this.reportServed) {
      lines.push(
        `   (the html report is in ${this.htmlDir}, not where the extension serves it, so no link)`
      );
    }
    const used = lastRun.disk.filter((d) => d.bytes > 0);
    if (used.length) {
      lines.push(
        `   disk    ${used
          .map((d) => `${path.basename(d.folder)} ${formatBytes(d.bytes)}`)
          .join(' · ')}`
      );
    }
    if (
      lastRun.disk.some(
        (d) => d.bytes >= DISK_HINT_BYTES && d.folder !== this.htmlDir
      )
    ) {
      lines.push(
        '   test-results is large; a run from a terminal or the Everest extension clears it'
      );
    }
    if (
      lastRun.mechanicsSteps > MECHANICS_TIP_THRESHOLD &&
      this.env.REPORTER_VERBOSITY !== 'steps' &&
      !lastRun.testServer
    ) {
      lines.push(
        '   tip     REPORTER_VERBOSITY=steps in .vscode/.e2e.custom.env trims the step log to the Gauge steps'
      );
    }
    for (const failure of lastRun.failures) {
      lines.push('', `   ✘ ${failure.title}  [${failure.status}]`);
      lines.push(`     ${failure.file}`);
      if (failure.reportLink) lines.push(`     report  ${failure.reportLink}`);
      if (failure.traceLink) lines.push(`     trace   ${failure.traceLink}`);
    }
    lines.push('');

    if (lastRun.openedBy === 'extension') {
      lines.push('   the Everest extension opens the report');
    } else if (lastRun.openedBy === 'reporter') {
      lines.push(
        `   opening the report (E2E_OPEN_REPORT=${lastRun.openPolicy})`
      );
    } else if (blocker) {
      lines.push(
        `   no browser to open here (${blocker}); open the report link from your machine`
      );
    } else if (lastRun.reportUrl && !lastRun.testServer) {
      lines.push(
        `   E2E_OPEN_REPORT=${lastRun.openPolicy}; set always | failure | never in .vscode/.e2e.custom.env`
      );
    }
    lines.push('');
    this.out(lines.join('\n') + '\n');
  }
}

module.exports = EverestReporter;
module.exports.internals = {
  isTestServerProcess,
  proxyPort,
  reportUrl,
  openPolicy,
  noLocalBrowser,
  sha1OfFile,
  htmlReportDir,
  classify,
  summaryLine,
  formatDuration,
  formatBytes,
  folderSize,
  openInBrowser,
};
