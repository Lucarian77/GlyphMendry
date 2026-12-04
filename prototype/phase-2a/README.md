# Phase 2A direct-file clipboard proof of concept

Build with `node scripts/build-phase2a.mjs` from the repository. Open `dist/phase-2a/index.html` directly from disk in Edge or Chrome. The browser should report `file:` and a secure context. `dist/phase-2a/native-fixture.html` is a separate static source for the native selection baseline. No server or extra package is needed.

## Manual check with synthetic content

1. Open the prototype and native fixture directly from disk. In the fixture, verify the heading, both Georgia font sizes, bold emphasis, list, and table. Select the page content with Ctrl+A and copy with Ctrl+C. Activate the prototype, focus the intake, and paste with Ctrl+V. Record both flavor lines and any appearance of inserted live content.
2. Choose **Copy synthetic rich specimen**, wait for the success result, and paste into the same or other installed browser's prototype. Both text flavors should appear when the browser supplies them. Compare the diagnostics with step 1. Browser-generated wrappers and whitespace differences are expected observations.
3. Choose **Copy captured plain text**, wait for success, then choose **Reset in-app data**. Confirm the fields clear and paste again. Only the plain flavor should be present. For the explicit manual fallback, choose **Select captured plain text** and use Ctrl+C yourself.
4. Open that tab's DevTools Network panel, select its Offline emulation, and reload the same file. Repeat the fixed copy and paste. Record any entry beyond the local document. Restore the tab's regular throttling setting when finished. A system-wide disconnect is unnecessary for this tab-local check.

If the existing browser policy denies a write, record the denial and try the manual selection action. Preserve the browser's ordinary protections. Edge profiles that permit the local DevTools pipe can run the scripted scenarios using `node scripts/test-phase2a-browser.mjs edge`. The harness may replace the OS clipboard with synthetic specimens. Save any current clipboard content yourself before running tests. Run the Chrome and Edge harnesses sequentially.

The proof does not mount clipboard HTML or offer cleaned rich copy. Diagnostic text is escaped. Only the fixed specimen provides HTML to the Clipboard API. No Word, Outlook, OneNote, or Firefox support is claimed from this test.
