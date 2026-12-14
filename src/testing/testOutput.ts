import { COVERAGE_BEGIN, COVERAGE_END } from './coverageExecution';
import { TEST_RESULT_PREFIX } from './testExecution';

// The runner prints one final report, possibly directly after a puts -nonewline.
const coverageTrailer = new RegExp(
    `^${COVERAGE_BEGIN}\\r?\\n(?:FILEHEX:(?:[0-9a-fA-F]{2})+\\r?\\n(?:LINE:\\d+:\\d+\\r?\\n)*)*${COVERAGE_END}(?:\\r?\\n)?$`
);

/** Preserve earlier marker-like output and keep incomplete reports out of the run totals. */
export function splitCoverageOutput(output: string): { output: string; report?: string } {
    const start = output.lastIndexOf(COVERAGE_BEGIN);
    if (start < 0) return { output };
    const report = output.slice(start);
    if (!coverageTrailer.test(report)) return { output };
    return { output: output.slice(0, start), report };
}

/** Keep runner protocol available to parsers while hiding it from test output. */
export function stripTestProtocolOutput(output: string, statusOnStdout = true): string {
    const text = output.replace(new RegExp(`${COVERAGE_BEGIN}[\\s\\S]*?${COVERAGE_END}(?:\\r?\\n)?`, 'g'), '');
    return statusOnStdout
        ? text.replace(new RegExp(`^${TEST_RESULT_PREFIX}(?:passed|failed|skipped)(?:\\r?\\n|$)`, 'gm'), '')
        : text;
}
