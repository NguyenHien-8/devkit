# Coverage fixtures

The files are original small programs and native outputs. Remove the final
`.txt` suffix in a temporary directory before regenerating. This keeps the
programs outside normal test discovery and preserves the report syntax.
The source fixture directory is never executed during import. Run the
[offline assertions](../../unit/quality-coverage.test.ts) with Bun and use
the [CLI suite](../../cli/cli-quality.test.ts) for the Git-bound campaign.

Generated on Windows x64. Timestamps, paths, object names, line endings and
session identifiers may differ. Compare decoded units and totals.

| Producer | Generation in a temporary directory | Independent expectation from the source |
| --- | --- | --- |
| Bun 1.5.0 | `bun test ./sample.test.ts --coverage-reporter=lcov --coverage-dir=lcov` | choose runs once, both source lines execute. |
| istanbul-lib-instrument 6.0.3 with Node 26.12.1 | Use the script below with the package installed outside DevKit. | Two statements and one function run. Only the true arm executes. |
| coverage.py 7.18.1 | `python -m coverage run --branch sample.py`, then `python -m coverage json` and `python -m coverage xml`. Replace the absolute XML source root with `.`. | Lines 1, 2, 3 and 5 run. The arc from 2 to 4 is missed. |
| JaCoCo 0.8.13 agent and CLI, Zulu javac 27 and Temurin 17 | `javac --release 17 -g Sample.java`, `java -javaagent:agent.jar=destfile=sample.exec,sessionid=fixture Sample`, `java -jar cli.jar report sample.exec --classfiles Sample.class --xml jacoco.xml` | Main and choose run, the constructor and one branch do not. The source counters show 9 of 13 instructions. |
| Go 1.26.2 | `go mod init demo`, then `go test -covermode=count -coverprofile=go.out .` | Two of three single-statement blocks execute. |
| rustc 1.99.1 with matching LLVM 23.1.1 tools | Use the commands below. The Windows remapped source prefix is `/src/src`. | Both functions run. Only the false arm's code region is missed. |

```js
const fs = require("node:fs")
const instrumenter = require("istanbul-lib-instrument").createInstrumenter()
eval(instrumenter.instrumentSync(fs.readFileSync("sample.js", "utf8"), "sample.js"))
fs.writeFileSync("istanbul.json", JSON.stringify(global.__coverage__))
```

```powershell
rustc -C instrument-coverage --remap-path-prefix "$PWD=/src" sample.rs
$env:LLVM_PROFILE_FILE = "sample.profraw"
.\sample.exe
llvm-profdata merge -sparse sample.profraw -o sample.profdata
llvm-cov export sample.exe '-instr-profile=sample.profdata' > llvm.json
```

See the [supported profiles](../../../docs/development/QUALITY.md#coverage-reader-contracts).
Reference implementations and formats include the [LCOV tracefile manual](https://manpages.debian.org/testing/lcov/geninfo.1.en.html#TRACEFILE_FORMAT),
[Istanbul file coverage](https://github.com/istanbuljs/istanbuljs/blob/main/packages/istanbul-lib-coverage/lib/file-coverage.js),
[coverage.py JSON](https://coverage.readthedocs.io/en/latest/commands/cmd_json.html),
[Cobertura DTD](https://github.com/cobertura/web/blob/master/htdocs/xml/coverage-04.dtd),
[JaCoCo counters](https://www.jacoco.org/jacoco/trunk/doc/counters.html),
[Go profiles](https://go.dev/src/cmd/vendor/golang.org/x/tools/cover/profile.go) and
[LLVM export](https://llvm.org/docs/CommandGuide/llvm-cov.html#llvm-cov-export).
