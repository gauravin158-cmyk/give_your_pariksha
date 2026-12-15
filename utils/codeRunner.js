const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile, spawn } = require('child_process');

const EXECUTION_TIMEOUT_MS = 2500;
const WANDBOX_URL = 'https://wandbox.org/api/compile.json';

function normalizeOutput(str) {
  if (!str) return '';
  return String(str)
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+$/g, ''))
    .join('\n')
    .trim();
}

function findLocalCompiler(language) {
  const envBin = language === 'c' ? process.env.GCC_PATH : process.env.GXX_PATH;
  const candidates = [];
  if (envBin) candidates.push(envBin);

  if (language === 'c') {
    candidates.push(
      'gcc',
      'clang',
      'C:\\msys64\\ucrt64\\bin\\gcc.exe',
      'C:\\msys64\\mingw64\\bin\\gcc.exe',
      'C:\\MinGW\\bin\\gcc.exe',
      'C:\\TDM-GCC-64\\bin\\gcc.exe',
      'C:\\Program Files\\LLVM\\bin\\clang.exe'
    );
  } else {
    candidates.push(
      'g++',
      'clang++',
      'C:\\msys64\\ucrt64\\bin\\g++.exe',
      'C:\\msys64\\mingw64\\bin\\g++.exe',
      'C:\\MinGW\\bin\\g++.exe',
      'C:\\TDM-GCC-64\\bin\\g++.exe',
      'C:\\Program Files\\LLVM\\bin\\clang++.exe'
    );
  }

  for (const cand of candidates) {
    if (cand.includes('\\') || cand.includes('/')) {
      if (fs.existsSync(cand)) return cand;
    }
  }

  // Fallback: probe PATH synchronously isn't great, so we test via async check below
  return null;
}

function probeCommand(cmd) {
  return new Promise((resolve) => {
    execFile(cmd, ['--version'], { timeout: 1500 }, (err) => {
      resolve(!err);
    });
  });
}

async function resolveCompilerBinary(language) {
  const direct = findLocalCompiler(language);
  if (direct) return direct;

  const pathNames = language === 'c' ? ['gcc', 'clang'] : ['g++', 'clang++'];
  for (const name of pathNames) {
    if (await probeCommand(name)) return name;
  }
  return null;
}

function compileLocally(compiler, srcPath, exePath, language) {
  return new Promise((resolve) => {
    const args =
      language === 'c'
        ? [srcPath, '-O2', '-std=c11', '-o', exePath]
        : [srcPath, '-O2', '-std=c++17', '-o', exePath];
    execFile(compiler, args, { timeout: 10000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        resolve({ ok: false, error: (stderr || stdout || err.message || 'Compilation failed').trim() });
      } else {
        resolve({ ok: true, error: '' });
      }
    });
  });
}

function executeBinary(exePath, stdinData) {
  return new Promise((resolve) => {
    const child = spawn(exePath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, EXECUTION_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < 256 * 1024) stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 64 * 1024) stderr += chunk.toString();
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ status: 'Runtime Error', stdout, stderr: err.message, exitCode: 1 });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        resolve({ status: 'Time Limit Exceeded', stdout, stderr: 'Execution exceeded 2.5 seconds', exitCode: -1 });
      } else if (code !== 0) {
        resolve({ status: 'Runtime Error', stdout, stderr: stderr || `Exited with code ${code}`, exitCode: code });
      } else {
        resolve({ status: 'OK', stdout, stderr, exitCode: 0 });
      }
    });

    child.stdin.write(stdinData || '');
    child.stdin.end();
  });
}

async function runViaWandbox(language, code, stdinData) {
  const compiler = language === 'c' ? 'gcc-head-c' : 'gcc-head';
  const options = language === 'c' ? 'c11,O2' : 'c++17,O2';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(WANDBOX_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        compiler,
        code,
        options,
        stdin: stdinData || '',
        save: false,
      }),
    });
    if (!res.ok) {
      throw new Error(`Compiler service returned HTTP ${res.status}`);
    }
    const data = await res.json();
    if (data.compiler_error && data.compiler_error.trim()) {
      return { compiled: false, compilerError: data.compiler_error.trim() };
    }
    if (data.signal) {
      return {
        compiled: true,
        status: data.signal === 'SIGXCPU' || data.signal === 'SIGKILL' ? 'Time Limit Exceeded' : 'Runtime Error',
        stdout: data.program_output || '',
        stderr: data.program_error || `Terminated by signal ${data.signal}`,
      };
    }
    if (String(data.status) !== '0') {
      return {
        compiled: true,
        status: 'Runtime Error',
        stdout: data.program_output || '',
        stderr: data.program_error || `Program exited with status ${data.status}`,
      };
    }
    return {
      compiled: true,
      status: 'OK',
      stdout: data.program_output || '',
      stderr: data.program_error || '',
    };
  } finally {
    clearTimeout(timeout);
  }
}

function buildCaseResult(tc, idx, execResult) {
  const expectedNorm = normalizeOutput(tc.expected_output);
  const actualNorm = normalizeOutput(execResult.stdout);

  let status = execResult.status;
  let passed = false;

  if (status === 'OK') {
    if (actualNorm === expectedNorm) {
      status = 'Passed';
      passed = true;
    } else {
      status = 'Wrong Answer';
      passed = false;
    }
  }

  return {
    testcaseNumber: idx + 1,
    testcaseId: tc.testcase_id,
    isHidden: Boolean(tc.is_hidden),
    status,
    passed,
    // Never leak hidden testcase inputs or expected outputs to the student browser
    input: tc.is_hidden ? null : tc.input_data,
    expectedOutput: tc.is_hidden ? null : tc.expected_output,
    actualOutput: tc.is_hidden ? null : execResult.stdout,
    stderr: tc.is_hidden ? null : execResult.stderr || '',
  };
}

/**
 * Compiles and executes C or C++ code against an array of test cases.
 */
async function runCodeAgainstTestCases({ language, code, testCases }) {
  const lang = language === 'c' ? 'c' : 'cpp';
  if (!code || !String(code).trim()) {
    return {
      runner: 'none',
      compiled: false,
      compilerError: 'Source code cannot be empty.',
      passedCount: 0,
      totalCount: testCases.length,
      allPassed: false,
      results: [],
    };
  }

  if (!testCases || testCases.length === 0) {
    return {
      runner: 'none',
      compiled: true,
      compilerError: '',
      passedCount: 0,
      totalCount: 0,
      allPassed: true,
      results: [],
    };
  }

  const localCompiler = await resolveCompilerBinary(lang);

  if (localCompiler) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `pariksha_${crypto.randomBytes(4).toString('hex')}_`));
    const srcPath = path.join(tmpDir, lang === 'c' ? 'solution.c' : 'solution.cpp');
    const exePath = path.join(tmpDir, process.platform === 'win32' ? 'solution.exe' : 'solution');

    try {
      fs.writeFileSync(srcPath, code, 'utf8');
      const comp = await compileLocally(localCompiler, srcPath, exePath, lang);
      if (!comp.ok) {
        return {
          runner: `local-${path.basename(localCompiler)}`,
          compiled: false,
          compilerError: comp.error,
          passedCount: 0,
          totalCount: testCases.length,
          allPassed: false,
          results: testCases.map((tc, idx) => ({
            testcaseNumber: idx + 1,
            testcaseId: tc.testcase_id,
            isHidden: Boolean(tc.is_hidden),
            status: 'Compilation Error',
            passed: false,
            input: tc.is_hidden ? null : tc.input_data,
            expectedOutput: tc.is_hidden ? null : tc.expected_output,
            actualOutput: null,
            stderr: null,
          })),
        };
      }

      const results = [];
      let passedCount = 0;
      for (let i = 0; i < testCases.length; i++) {
        const execRes = await executeBinary(exePath, testCases[i].input_data);
        const item = buildCaseResult(testCases[i], i, execRes);
        if (item.passed) passedCount += 1;
        results.push(item);
      }

      return {
        runner: `local-${path.basename(localCompiler)}`,
        compiled: true,
        compilerError: '',
        passedCount,
        totalCount: testCases.length,
        allPassed: passedCount === testCases.length,
        results,
      };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  // Remote Wandbox GCC fallback when local gcc/g++ is not installed
  try {
    const firstRun = await runViaWandbox(lang, code, testCases[0].input_data);
    if (!firstRun.compiled) {
      return {
        runner: 'wandbox-gcc',
        compiled: false,
        compilerError: firstRun.compilerError,
        passedCount: 0,
        totalCount: testCases.length,
        allPassed: false,
        results: testCases.map((tc, idx) => ({
          testcaseNumber: idx + 1,
          testcaseId: tc.testcase_id,
          isHidden: Boolean(tc.is_hidden),
          status: 'Compilation Error',
          passed: false,
          input: tc.is_hidden ? null : tc.input_data,
          expectedOutput: tc.is_hidden ? null : tc.expected_output,
          actualOutput: null,
          stderr: null,
        })),
      };
    }

    const results = [];
    let passedCount = 0;

    const firstResult = buildCaseResult(testCases[0], 0, firstRun);
    if (firstResult.passed) passedCount += 1;
    results.push(firstResult);

    // Run remaining test cases in parallel batches of 3 for snappy UX
    for (let i = 1; i < testCases.length; i += 3) {
      const batch = testCases.slice(i, i + 3);
      const runs = await Promise.all(batch.map((tc) => runViaWandbox(lang, code, tc.input_data)));
      runs.forEach((r, offset) => {
        const item = buildCaseResult(batch[offset], i + offset, r);
        if (item.passed) passedCount += 1;
        results.push(item);
      });
    }

    return {
      runner: 'wandbox-gcc',
      compiled: true,
      compilerError: '',
      passedCount,
      totalCount: testCases.length,
      allPassed: passedCount === testCases.length,
      results,
    };
  } catch (err) {
    return {
      runner: 'unavailable',
      compiled: false,
      compilerError: `No local gcc/g++ compiler found and remote compiler service could not be reached (${err.message}). Install MinGW/GCC or ensure internet access.`,
      passedCount: 0,
      totalCount: testCases.length,
      allPassed: false,
      results: [],
    };
  }
}

module.exports = {
  runCodeAgainstTestCases,
  normalizeOutput,
};
