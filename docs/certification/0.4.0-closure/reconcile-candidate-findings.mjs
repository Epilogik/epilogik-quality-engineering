// Add reviewed, run-specific diagnoses to the historical defect register. Match
// the native observation, not just repository name, failing exit, or a status.
import {existsSync,mkdirSync,readFileSync,renameSync,writeFileSync} from "node:fs";
import {dirname,join,relative,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {execFileSync} from "node:child_process";
import {sha,validateEvidence} from "../../../scripts/closure-accounting.mjs";
import {runtimeFingerprint} from "../../../runner/dist/runtime-identity.js";
if(process.platform!=="linux")throw Error("Linux only");
const out=dirname(fileURLToPath(import.meta.url)),ws=resolve(process.argv[2]),target=join(out,"candidate-findings.json");
const findings=existsSync(target)?JSON.parse(readFileSync(target)).findings:[];
function inspect(path,id,expected,review){
  const project=join(ws,path),base=join(project,"qe-results");
  const dir=[base,join(base,"history",id)].find(d=>existsSync(join(d,"current.json")) && JSON.parse(readFileSync(join(d,"current.json"))).runId===id && JSON.parse(readFileSync(join(d,"current.json"))).gate==="FAIL");
  if(!dir)return;
  const bytes=readFileSync(join(dir,"report.json")),r=JSON.parse(bytes);
  validateEvidence(r,JSON.parse(readFileSync(join(dir,"current.json"))),readFileSync(join(dir,"gate.env"),"utf8"),expected);
  if(r.runId!==id || r.gate!=="FAIL")throw Error("Unexpected report");
  const check=r.checks.find(c=>c.id===review.check && c.status==="FAIL");
  if(!check)throw Error(`Expected failing ${review.check} in ${id}`);
  const details=review.inspect(check,project);if(!details)return;
  const finding={id:review.id,repository:expected,runId:id,scope:r.scope,gate:r.gate,reportSha256:sha(bytes),
    check:check.id,category:review.category,eqesRelated:review.eqesRelated??false,severity:review.severity,owner:review.owner,
    diagnosis:review.diagnosis,remediation:review.remediation,...details};
  const i=findings.findIndex(f=>f.id===finding.id);
  if(i>=0)findings[i]=finding;else findings.push(finding);
}
inspect("platform/epilogik-audit","17fcbe14-8278-49b1-928d-8a734c55cd42","epilogik-audit",{
  id:"AUD-RC-01",check:"unit",category:5,severity:"high",owner:"Audit PostgreSQL test fixture maintainers",
  diagnosis:"The Testcontainers ResourceReaper static initializer timed out in its image-name regular expression. The PostgreSQL fixture failed to initialize; the affected test assertions did not run. Docker API preflight and solution build succeeded. The cause of the regex timeout is not established.",
  remediation:"Repeat on an unloaded isolated Linux host; if reproducible, inspect the pinned Testcontainers image parser/library. Do not waive the failed cases or disable the resource reaper.",
  inspect(c,root){
    const matches=c.structured.failedTests.filter(t=>t.message?.includes("RegexMatchTimeoutException") && t.message.includes("ResourceReaper"));
    if(!matches.length)return;
    const log=c.logPath.replace(/^.*?(qe-results\/)/,"$1"),bytes=readFileSync(join(root,log));
    if(!bytes.includes("Testcontainers.Images.MatchImage.Match")||!bytes.includes("Epilogik.Audit.Tests.PostgresFixture..ctor"))throw Error("Unexpected Audit fixture trace");
    return {testFile:"tests/Epilogik.Audit.Tests/PostgresFixture.cs",testLine:14,passed:c.structured.passedTests,
      failedCaseCount:matches.length,cases:matches.map(t=>({id:t.id,name:t.name})),message:matches[0].message,
      stack:["Testcontainers.Images.MatchImage.Match","Testcontainers.Containers.ResourceReaper..cctor","Epilogik.Audit.Tests.PostgresFixture..ctor"],
      evidence:relative(ws,join(root,log)),evidenceSha256:sha(bytes)};
  }});
inspect("products/ai/epilogik-ai","9af7492e-f8d8-4962-9acf-2692886dbf05","epilogik-ai",{
  id:"AI-RC-01",check:"typecheck",category:5,severity:"medium",owner:"AI commerce policy test maintainers",
  diagnosis:"Pyright ran successfully as a checker and found two diagnostics on one dictionary update in the commerce test helper. The inferred default-value type is narrower than its object-valued overrides. This is not a missing Python executable.",
  remediation:"Type the test helper's overrides to match the policy fields, retain the runtime assertions, and rerun Pyright and the fixture tests.",
  inspect(c,root){
    const a=c.structured.artifact,bytes=readFileSync(join(root,a.path)),native=JSON.parse(bytes);
    if(sha(bytes)!==a.sha256)throw Error("Pyright artifact does not match");
    const ds=native.generalDiagnostics.filter(d=>d.severity==="error" && d.file.endsWith("/tests/unit/test_commerce_ai_policy.py") && d.range.start.line===52);
    if(!ds.length)return;
    return {testFile:"tests/unit/test_commerce_ai_policy.py",testLine:53,testName:"_policy (fixture helper, not an executed test)",cases:ds.map(d=>({rule:d.rule,message:d.message})),stack:null,evidence:relative(ws,join(root,a.path)),evidenceSha256:a.sha256};
  }});
inspect("products/ai/epilogik-ai","9af7492e-f8d8-4962-9acf-2692886dbf05","epilogik-ai",{
  id:"AI-RC-02",check:"unit",category:5,eqesRelated:true,severity:"high",owner:"AI cross-language contract fixtures / EQES Python launcher",
  diagnosis:"Pytest collection failed before Tier 1 assertions: indexing parents[2] from the shallow /workspace mount raised IndexError. Testcontainers and gateway credentials are not involved.",
  remediation:"Keep the shallow standalone fixture portable (local AI commit 06ba968). Preserve the real suite layout and read-only sibling source when available. Run both the contract fixture and the complete selected suite.",
  inspect(c,root){
    const log=c.logPath.replace(/^.*?(qe-results\/)/,"$1"),bytes=readFileSync(join(root,log));
    if(!bytes.includes("IndexError: 2") || !bytes.includes("test_security_context_wire.py"))return;
    return {testFile:"tests/contract/test_security_context_wire.py",testLine:36,testName:"module collection",message:"IndexError: 2",
      stack:["REPO_ROOT.parents[2]","pathlib._PathParents.__getitem__"],evidence:relative(ws,join(root,log)),evidenceSha256:sha(bytes)};
  }});
inspect("platform/epilogik-audit","def5ff13-c494-405c-8adc-c5a9b2823316","epilogik-audit",{
  id:"AUD-RC-02",check:"build",category:7,severity:"high",owner:"Private NuGet feed / local certification harness",
  diagnosis:"The standalone isolated checkout selected private packages instead of suite project references. NuGet rejected the feed certificate chain; product tests did not execute.",
  remediation:"Use the normal sibling source layout for suite regression. The separate clean private-package restore still requires trusted TLS and a package-read credential.",
  inspect(c,root){
    const name=String(c.logPath).replace(/^.*?(qe-results\/)/,"$1"),bytes=readFileSync(join(root,name));
    if(!bytes.includes("NU1301") || !bytes.includes("PartialChain"))return;
    return {evidence:relative(ws,join(root,name)),evidenceSha256:sha(bytes),testName:null};
  }});
const runtime=await runtimeFingerprint();
const baselineFile=join(out,"reader-baseline.json"),baseline=existsSync(baselineFile)?JSON.parse(readFileSync(baselineFile)).runtimeSha256:null;
const retain=f=>{const i=findings.findIndex(x=>x.id===f.id);if(i<0)findings.push(f);else findings[i]=f;};
const before=JSON.parse(readFileSync(join(out,"python-junit-reader-before.json")));
const after=JSON.parse(readFileSync(join(out,"python-junit-reader-after.json")));
const oldAi="91c9f02b-493e-4b30-b9ee-eaf798e140e9";
const {SaxesParser}=createRequire(new URL("../../../runner/package.json",import.meta.url))("saxes");
const proofPath=relative(ws,join(out,"python-junit-reader-after.json")),proofBytes=readFileSync(join(ws,proofPath));
if(before.path===after.path && before.adapterRead.bytes<after.adapterRead.bytes && !before.adapterRead.valid && after.adapterRead.valid &&
   before.retained.sha256===after.adapterRead.sha256 && after.runtimeSha256===runtime && after.parserReplay.failed===4){
  const project=join(ws,"products/ai/epilogik-ai"),base=join(project,"qe-results");
  const dir=[base,join(base,"history",oldAi)].find(d=>existsSync(join(d,"report.json")) && JSON.parse(readFileSync(join(d,"report.json"))).runId===oldAi);
  if(dir){const bytes=readFileSync(join(dir,"report.json")),r=JSON.parse(bytes);
    if(r.gate==="FAIL" && r.checks.some(c=>c.id==="unit" && c.structured?.evidenceValid===false && c.summary.includes(before.adapterRead.error)))retain({
      id:"AI-JUNIT-SHORT-READ",repository:r.application,runId:r.runId,scope:r.scope,gate:r.gate,reportSha256:sha(bytes),check:"unit",
      category:2,eqesRelated:true,severity:"high",owner:"EQES native evidence reader",
      diagnosis:"The Docker bind returned a short successful read. The old reader passed 65,512 bytes of a complete 126,705-byte JUnit document to the parser.",
      remediation:"Read the declared size to completion, reject premature EOF and concurrent mutation. Same-file replay preserved the producer SHA-256 and all four pytest failures.",
      evidence:proofPath,evidenceSha256:sha(proofBytes),before:before.adapterRead,after:after.parserReplay
    });
    const native=readFileSync(join(project,after.path));
    if(sha(native)!==after.retained.sha256)throw Error("Retained AI junit changed");
    const parser=new SaxesParser(),cases=[];let active;
    parser.on("opentag",t=>{
      if(t.name==="testcase")active={name:`${t.attributes.classname}::${t.attributes.name}`};
      if(active && ["failure","error"].includes(t.name))cases.push(active);
    });
    parser.on("closetag",t=>{if(t.name==="testcase")active=null;});
    parser.write(native.toString("utf8")).close();
    const group=(suffix,matching,description,action)=>{if(matching.length)retain({
      id:`AI-${oldAi}-${suffix}`,repository:r.application,scope:r.scope,gate:r.gate,runId:r.runId,reportSha256:sha(bytes),check:"unit",
      category:5,eqesRelated:false,severity:"high",owner:"AI test maintainers",cases:matching,failedCaseCount:matching.length,
      diagnosis:description,remediation:action,evidence:relative(ws,join(project,after.path)),evidenceSha256:sha(native)
    });};
    group("health",cases.filter(t=>t.name.startsWith("tests.unit.test_health_api::")),
      "The Health recording transport observed no downstream requests. The fixture modified the last client in the container list, which belongs to Commerce; Health used its separately bound client.",
      "Select the Health client explicitly and exercise all original assertions against the same fake transport.");
    group("jwks-clock",cases.filter(t=>t.name.endsWith("test_an_unreachable_identity_serves_the_last_known_good_set_then_fails_closed")),
      "The real-clock assertion expected availability inside the grace interval and observed refusal. An independently executed security slice passed; neither result is a bypass.",
      "Use controlled time to distinguish scheduling delay from an availability defect without weakening expiry.");
  }
}
for(const [repository,path] of Object.entries({
  "life-os-core":"products/lifeos/life-os-core","epilogik-audit":"platform/epilogik-audit","shared-dotnet":"platform/shared-dotnet",
  "epilogik-ai":"products/ai/epilogik-ai","epilogik-ui":"platform/epilogik-ui","epilogik-web":"products/web/epilogik-web"
})){
  const project=join(ws,path),base=join(project,"qe-results");
  if(!existsSync(join(base,"current.json")) || !existsSync(join(base,"gate.env")))continue;
  const current=JSON.parse(readFileSync(join(base,"current.json")));
  if(!["FAIL","PASS","BLOCKED"].includes(current.gate))continue;
  const bytes=readFileSync(join(base,"report.json")),r=JSON.parse(bytes);
  validateEvidence(r,current,readFileSync(join(base,"gate.env"),"utf8"),repository);
  if(![runtime,baseline].includes(r.environment.runtimeSha256) || r.scope!=="regression")continue;
  for(const c of r.checks.filter(c=>c.status==="FAIL")){
    if(c.logPath && (repository==="epilogik-ai" || repository==="epilogik-web")){
      const logName=String(c.logPath).replace(/^.*?(qe-results\/)/,"$1"),log=readFileSync(join(project,logName)),evidence=relative(ws,join(project,logName));
      const common={repository,runId:r.runId,scope:r.scope,gate:r.gate,reportSha256:sha(bytes),check:c.id,required:c.required,
        eqesRelated:false,severity:"high",evidence,evidenceSha256:sha(log)};
      if(repository==="epilogik-web" && c.id==="e2e" && c.adapter==="playwright" && c.exitCode===1 && /^[a-f0-9-]{36}$/.test(r.runId)){
        const path=join(out,"web-prerequisite",r.runId,"browser-observations.json");
        if(existsSync(path)){
          const native=readFileSync(path),b=JSON.parse(native),text=log.toString();
          if(b.runId!==r.runId || b.source!==r.repository.commit || b.runtimeSha256!==r.environment.runtimeSha256 ||
            b.reportSha256!==common.reportSha256 || b.logSha256!==common.evidenceSha256 || !Array.isArray(b.cases) ||
            b.cases.length!==b.failed || b.passed+b.failed+b.skipped!==b.discovered ||
            new Set(b.cases.map(x=>x.name)).size!==b.failed ||
            ![`${b.failed} failed`,`${b.skipped} skipped`,`${b.passed} passed`,`Running ${b.discovered} tests using`].every(s=>text.includes(s)) ||
            !b.cases.every(x=>["navigation","visibility"].includes(x.group) && x.status==="FAIL" && /^[a-f0-9]{64}$/.test(x.contextSha256) &&
              text.includes(x.contextPath) && text.includes(x.testLocation) && text.includes(x.name.split(" >> ").at(-1))))
            throw Error("Browser diagnostic set disagrees with the completed product reporter");
          for(const [group,category,owner,diagnosis,remediation] of [
            ["visibility",6,"Web Account UI and signed-out flow owners","The expected signed-out heading or sign-in control was not visible within the assertion window. This is observed application behavior in the isolated local flow, not proof of a credential or redirect defect.","Review the recorded page state and pending session check before changing UI expectations. Rerun the affected routes with timing and network diagnostics."],
            ["navigation",5,"Web browser-test environment maintainers","Browser navigation timed out or aborted before the test could inspect the intended behavior. The result is a failed browser run, not proof of a defective destination page.","Separate browser/server startup and navigation time in the local fixture. Do not waive the original assertion or count unexecuted downstream behavior."]
          ]){
            const cases=b.cases.filter(x=>x.group===group);
            if(cases.length)retain({...common,id:`web-${r.runId}-browser-${group}`,category,owner,diagnosis,remediation,cases,failedCaseCount:cases.length,
              sessionCheckVisible:cases.filter(x=>x.sessionCheckVisible).length,evidence:relative(ws,path),evidenceSha256:sha(native),
              originalLog:evidence,originalLogSha256:common.evidenceSha256});
          }
        }
      }
      if(repository==="epilogik-web" && log.includes("EAI_AGAIN fonts.googleapis.com") && log.includes("Failed to fetch"))
        retain({...common,id:`web-${r.runId}-${c.id}-fonts`,category:7,owner:"Web build environment",
          diagnosis:"Next's production build could not resolve the public Google Fonts endpoint for its configured fonts in the restricted environment.",
          remediation:"Retain this exact gate. Repeat the affected build with ordinary trusted HTTPS to the configured public font endpoints; do not claim a browser or application regression passed from that build alone."});
      if(repository==="epilogik-web" && c.id==="contract" && log.includes("matches the committed sha256, so a re-pin is deliberate")){
        const key="packages/commerce-client/contracts/epilogik-commerce.openapi.json",rev=r.repository.commit;
        if(!/^[a-f0-9]{40}$/.test(rev))throw Error("No Web source revision");
        const gitFile=p=>execFileSync("git",["-c",`safe.directory=${project}`,"-C",project,"cat-file","blob",`${rev}:${p}`],{maxBuffer:24_000_000,timeout:30_000});
        const input=readFileSync(join(project,key)),blob=gitFile(key),pin=gitFile(key+".sha256").toString().trim();
        const canonical=sha(blob),working=sha(input),normalized=sha(input.toString().replaceAll("\r\n","\n"));
        if(working!==pin && log.includes(working) && log.includes(pin) && (working===canonical||normalized===canonical))
          retain({...common,id:`web-${r.runId}-commerce-pin`,category:canonical===pin?5:6,owner:"Web Commerce client contract owner",
            testFile:"packages/commerce-client/src/contract.test.ts",testLine:86,testName:"matches the committed sha256, so a re-pin is deliberate",
            diagnosis:canonical===pin?"The materialized contract's bytes differ from the pin only by checkout line endings; the frozen Git blob matches.":
            "The committed Web Commerce contract and its committed SHA-256 pin disagree; the test hashed the real materialized input and refused it.",
            gitCommit:rev,committedSha256:canonical,workingSha256:working,expectedSha256:pin,
            remediation:"Verify against the producer contract before deliberately updating a pin. Do not mask the byte mismatch or auto-bless a new digest."});
      }
      if(repository==="epilogik-web" && c.id==="security" && c.adapter==="npm-audit" && c.structured?.errorCount>0){
        const file=join(base,"npm-audit.json"),native=existsSync(file)?readFileSync(file):null,counts=native && JSON.parse(native).metadata?.vulnerabilities;
        if(counts?.critical+counts?.high===c.structured.errorCount && c.summary.includes(`critical=${counts.critical}, high=${counts.high}`)){
          if(!/^[a-f0-9-]{36}$/.test(r.runId))throw Error("Invalid Web run identity");
          const archive=join(out,"web-prerequisite",r.runId,"npm-audit.json");
          mkdirSync(dirname(archive),{recursive:true});
          if(existsSync(archive)){if(sha(readFileSync(archive))!==sha(native))throw Error("Conflicting historical npm audit output");}
          else writeFileSync(archive,native,{flag:"wx"});
          retain({...common,id:`web-${r.runId}-optional-audit`,category:6,owner:"Web dependency maintainers",policyCounts:counts,
            evidence:relative(ws,archive),evidenceSha256:sha(native),diagnosis:"The native npm advisory inventory exceeded the configured optional severity policy. This is a dependency-policy observation, not an exploitability claim.",
            remediation:"Review the lockfile findings and upgrade affected packages through the ordinary product workflow."});
        }
      }
      if(repository==="epilogik-ai" && c.id==="unit"){
        const failures=c.structured?.failedTests??[];
        for(const [suffix,filter,testFile,diagnosis,remediation] of [
          ["health",x=>/test_health_api[.:]/.test(x.name),"tests/unit/test_health_api.py","Health cases failed while their fixture replaced the last constructed HTTP client, not the HealthGateway's own client.","Bind the fake to the Health gateway client; rerun the Health tests without changing production behavior."],
          ["jwks-clock",x=>x.name.endsWith("test_an_unreachable_identity_serves_the_last_known_good_set_then_fails_closed"),"tests/unit/test_identity_jwks_revocation.py","The wall-clock grace-window assertion failed; the resolver refused a key set it considered expired. This is not evidence that authentication was bypassed; the scheduling cause is not established.","Recheck the fixture with controlled time and preserve both sides of the grace-window assertion."]
        ]){
          const cases=failures.filter(filter);
          if(cases.length && cases.every(x=>log.includes(x.name.split("::").at(-1))))
            retain({...common,id:`ai-${r.runId}-${suffix}`,category:5,owner:"AI test maintainers",testFile,diagnosis,remediation,
              cases:cases.map(({name,message})=>({name,message})),failedCaseCount:cases.length,native:c.structured.artifact});
        }
      }
    }
    const time=c.reason==="timeout";
    const fixture=c.structured?.failedTests?.filter(t=>t.message?.includes("RegexMatchTimeoutException") && t.message.includes("ResourceReaper"))??[];
    if(c.logPath && ["life-os-core","shared-dotnet"].includes(repository)){
      const logName=String(c.logPath).replace(/^.*?(qe-results\/)/,"$1"),log=readFileSync(join(project,logName));
      const pg=repository==="life-os-core" && log.includes("LifeOsTestDatabase.InitializeAsync()") && log.includes("Npgsql.NpgsqlException : The operation has timed out");
      const mq=repository==="shared-dotnet" && log.includes("RabbitRecoveryTestBase.StartHostAsync") && log.includes("waiting for: consumer topology");
      if(pg||mq){
        const cases=(c.structured?.failedTests??[]).filter(t=>pg?t.message?.includes("operation has timed out"):t.message?.includes("consumer topology"));
        const id=`${repository}-${r.runId}-${c.id}-fixture`,f={id,repository,runId:r.runId,scope:r.scope,gate:r.gate,reportSha256:sha(bytes),check:c.id,
          required:c.required,category:5,eqesRelated:false,severity:"high",owner:pg?"LifeOS relational test database fixture":"Shared messaging recovery fixture",
          diagnosis:pg?"Npgsql timed out opening the application test template database during fixture migration. The shared lazy initializer raised that exception in subsequent tests; product assertions did not run for these cases. The underlying connection timeout is not attributed to product behavior.":
          "The Rabbit recovery fixture waits for consumer topology at the test process's loopback address, although its broker port is published on the Docker host. This is separate from the successful isolated broker messaging cases.",
          testFile:pg?"tests/LifeOS.Application.Tests/LifeOsTestDatabase.cs":"tests/Epilogik.Shared.Tests/Messaging/RabbitRecoveryTestBase.cs",
          stack:pg?["NpgsqlConnector.ConnectAsync","GetAppliedMigrationsAsync","LifeOsTestDatabase.InitializeAsync"]:["RabbitRecoveryTestBase.WaitAsync","RabbitRecoveryTestBase.StartHostAsync"],
          remediation:pg?"Repeat against a disposable known-reachable PostgreSQL instance; retain all relational assertions.":"Use the Testcontainers-reported hostname and repeat the scoped real recovery test.",
          evidence:relative(ws,join(project,logName)),evidenceSha256:sha(log),failedCaseCount:cases.length,cases:cases.map(({id,name,message})=>({id,name,message}))};
        const at=findings.findIndex(x=>x.id===id);if(at<0)findings.push(f);else findings[at]=f;
      }
    }
    if(!time && !fixture.length)continue;
    const name=String(c.logPath).replace(/^.*?(qe-results\/)/,"$1"),log=readFileSync(join(project,name));
    if(!time && !log.includes("Testcontainers.Images.MatchImage.Match"))continue;
    const messagingDeadline=time && repository==="life-os-core" && c.id==="integration" &&
      log.includes("WolverineGoldenPathTests.Consumes_raw_json_then_publishes_contracted_event_with_propagated_trace") &&
      log.includes("Timed out after 30s waiting for: probe row written") && c.structured?.passedTests>0;
    const coldWeb=time && repository==="epilogik-web" && c.id==="build" && c.required &&
      log.includes("Compiled successfully") && log.includes("Finished TypeScript") &&
      log.includes("Force killed Turborepo tasks") && log.includes("0 cached");
    const pageProgress=coldWeb && [...log.toString().matchAll(/Generating static pages[^\r\n]*\((\d+)\/(\d+)\)/g)].at(-1);
    const id=`${repository}-${r.runId}-${c.id}`;
    const f={id,repository,runId:r.runId,scope:r.scope,gate:r.gate,reportSha256:sha(bytes),check:c.id,
      category:time&&!messagingDeadline?null:5,owner:messagingDeadline?"LifeOS messaging integration test maintainers":`${repository} test environment`,eqesRelated:time&&!messagingDeadline?null:false,severity:"high",
      diagnosis:time?`The ${c.id} process hit its ${c.durationMs} ms observed duration and was classified as a timeout. No application defect can be inferred from this alone.`:
      `The Testcontainers ResourceReaper initializer failed before ${fixture.length} test assertions (image-name regular expression timeout).`,
      attributionLimit:time?"Execution environment / deadline, root cause not demonstrated.":"Fixture stack reproduced; underlying host or library cause not demonstrated.",
      evidence:relative(ws,join(project,name)),evidenceSha256:sha(log),
      remediation:time?"Inspect the last emitted build/test records and repeat on isolated local Linux storage without weakening the gate.":
      "Diagnose the pinned fixture and its image parser; retain the failed gate.",
      ...(time?{}:{failedCaseCount:fixture.length,cases:fixture.map(t=>({id:t.id,name:t.name}))})};
    if(messagingDeadline)Object.assign(f,{
      diagnosis:"API TRX completed. In the next (messaging) assembly, xUnit reported the 30s probe-row assertion failure; the entire integration command subsequently hit its configured deadline before the messaging TRX was finalized.",
      attributionLimit:"Category 5 identifies the incomplete integration test run, not the underlying cause of missing message delivery. The text-only failure is not added to native TRX totals.",
      testName:"LifeOS.Messaging.Tests.WolverineGoldenPathTests.Consumes_raw_json_then_publishes_contracted_event_with_propagated_trace",
      testFile:"tests/LifeOS.Messaging.Tests/WolverineGoldenPathTests.cs",testLine:26,
      message:"Timed out after 30s waiting for: probe row written",stack:["WolverineGoldenPathTests.WaitUntilAsync","Consumes_raw_json_then_publishes_contracted_event_with_propagated_trace"],
      remediation:"Run the messaging fixture alone against its disposable broker/database. Determine whether the listener consumed the event and the transaction committed; retain the missing-row assertion and original gate."});
    if(pageProgress && Number(pageProgress[1])<Number(pageProgress[2]))Object.assign(f,{
      category:5,eqesRelated:false,owner:"Web build/test infrastructure maintainers",
      diagnosis:`The cold Web build exceeded the configured execution budget. Webpack compiled and TypeScript finished. The last logged static-page progress was ${pageProgress[1]}/${pageProgress[2]} before the task was terminated; there was no successful build result.`,
      attributionLimit:"Category 5 identifies a consumer build-budget failure under these local test conditions. The last logged count is not a final count; it does not identify a defective page, a compiler error, or an intrinsic product slowdown.",
      lastReportedPageProgress:{pages:Number(pageProgress[1]),total:Number(pageProgress[2])},
      remediation:"Profile the same cold Web build on a representative local host and establish an owner-approved budget or build improvement. Keep dependency-blocked cases unexecuted and the observed strict gate failed."
    });
    const i=findings.findIndex(x=>x.id===id);if(i<0)findings.push(f);else findings[i]=f;
  }
}
writeFileSync(target+".tmp",JSON.stringify({cohort:"Reviewed local consumer findings; unique run/report hashes. Historical gates are not rewritten.",findings},null,2)+"\n");
renameSync(target+".tmp",target);console.log(`Bound ${findings.length} reviewed diagnoses to actual reports.`);
