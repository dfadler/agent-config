# Ids: crockford (Douglas Crockford). Read by grep on a cited id, never whole. Marks per R2.5; n = sources counted in the corpus evidence line.
| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| CROCKFORD-134 | Use encoders and parameterised APIs for every nested language; never build JSON, SQL or HTML by concatenation. | T | 1 | https://www.youtube.com/watch?v=zKuFu19LgZA |
| CROCKFORD-080 | Never trust the client: validate on the server, encode output for its context; client checks serve only the user experience. | - | 3 | https://www.youtube.com/watch?v=sjmQsWhVGKw |
| CROCKFORD-010 | No `with`, `eval`, `new Function(string)` or string arguments to timers. | - | 12 | https://www.crockford.com/code.html |
| CROCKFORD-118 | Use the native JSON parser, not `eval`; the guarded-eval era is over. | D | 4 | https://www.youtube.com/watch?v=-C-JoyNuQJs |
| CROCKFORD-078 | Security cannot be added later; build it in from the start. Slogan level, no checklist. | - | 8 | https://www.crockford.com/living.html |
| CROCKFORD-093 | Fail early: represent "no result" with an explicit null-like value, not an in-band sentinel such as -1. | - | 3 | https://www.youtube.com/watch?v=_cY1f7Eq3kg |
| CROCKFORD-036 | Drop `null`; compare explicitly instead of relying on truthiness. He is inconsistent on null versus undefined. | C | 6 | https://www.youtube.com/watch?v=PSGEjv3Tqo0 |
| CROCKFORD-145 | adapted: a guard `&&` or a logical-or default catches falsy 0 and ""; `??` is the safer modern default. | - | 2 | https://www.youtube.com/watch?v=v2ifWcnQs6M |
| CROCKFORD-144 | Give `parseInt` a radix; unary `+` converts. The octal reason was ES3-era; the radix habit is harmless. | D | 2 | https://www.youtube.com/watch?v=RO1Wnu-xKoY |
| CROCKFORD-121 | Without decimal support, work in integer minor units consistently and order floating-point operations. | T | 1 | https://www.youtube.com/watch?v=ZgETMYsmmtU |
| CROCKFORD-091 | Overflow must never be silent; handle it deliberately. Saturation suits graphics, not finance. | - | 7 | https://www.youtube.com/watch?v=_cY1f7Eq3kg |
| CROCKFORD-090 | One decimal number type (DEC64) so 0.1 + 0.2 equals 0.3. Unadopted proposal, not practice. | D | 10 | https://www.crockford.com/dec64.html |
| CROCKFORD-122 | Well-formed and valid is not correct and relevant; the application must validate its own inputs. | - | 2 | https://www.youtube.com/watch?v=TjVcVWB0oFk |
| CROCKFORD-002 | Style exists to prevent errors; a code form that can hide a defect is defective. | - | 12 | https://www.crockford.com/code.html |
| CROCKFORD-012 | End each switch case with break, return or throw; avoid comma operator, assignment in conditions, labels. | - | 8 | https://www.crockford.com/code.html |
| CROCKFORD-014 | Make the program look like what it does; avoid implicit behaviour and forms hard to tell from common errors. | - | 4 | https://www.crockford.com/onjs/8.pptx |
| CROCKFORD-015 | If a safe equivalent costs nothing, use it even where the risky form happens to work. | - | 2 | https://www.youtube.com/watch?v=NJvwK-HNqNY |
| CROCKFORD-146 | Expression statements should be only assignments and calls: no `&&` for control flow, no assignment in conditions. | T | 1 | https://www.youtube.com/watch?v=v2ifWcnQs6M |
| CROCKFORD-007 | Use strict equality, never `==`. | - | 8 | https://www.crockford.com/onjs/8.pptx |
| CROCKFORD-081 | Do not load scripts you do not control; scripts from two sources in one trust domain are not secure. | - | 10 | https://www.youtube.com/watch?v=M2GuXIRIvPk |
| CROCKFORD-079 | Complexity is the root of insecurity; keep the system small enough to reason about. | - | 8 | https://www.youtube.com/watch?v=lVezcdfjWis |
| CROCKFORD-025 | Avoid big frameworks; each is a trap and costly to leave. Opinion, no benchmark. | C | 6 | https://www.crockford.com/qa3.html |
| CROCKFORD-063 | Count the full cost of a feature: development, deployment, maintenance, bloat, download, user confusion. | - | 4 | https://www.crockford.com/pp/quality.pptx |
| CROCKFORD-123 | Bloat, not language features, is the main web speed problem; write less code. Opinion; a figure was exaggerated. | C | 2 | https://www.youtube.com/watch?v=hlNTy8baxiQ |
| CROCKFORD-124 | Adopt a new feature only if it makes your code better; new syntax does not rescue bad code. | - | 3 | https://www.youtube.com/watch?v=hlNTy8baxiQ |
| CROCKFORD-101 | Design by subtraction: simplicity comes from taking things out. | - | 8 | https://pldb.io/blog/douglasCrockford.html |
| CROCKFORD-141 | Unit tests are overrated; errors live between units; prefer property-based tests. Opinion without data. | C | 2 | https://www.youtube.com/watch?v=DxnYQRuLX7Q |
| CROCKFORD-017 | Comment to explain why, skip the obvious, and keep comments in step with the code. | - | 3 | https://www.crockford.com/code.html |
| CROCKFORD-061 | Optimise only after measuring, and only slow parts; replacing an algorithm beats fiddling with code. | - | 9 | https://www.crockford.com/pp/managing.pptx |
| CROCKFORD-034 | Compose rather than inherit; avoid `extends` and classes. Contested; reversed from his 2009 advice. | C | 12 | https://www.youtube.com/watch?v=PSGEjv3Tqo0 |
| CROCKFORD-035 | Write without `this`, `new` and prototypes. Personal, ES5-era stance. | C | 5 | https://www.youtube.com/watch?v=PSGEjv3Tqo0 |
| CROCKFORD-092 | Zero absorbs: 0 times anything is zero, including NaN. Idiosyncratic numeric proposal. | C | 4 | https://www.youtube.com/watch?v=ZMOdHCDoakY |
| CROCKFORD-055 | Test regardless of static typing; type checkers catch mostly what tests find quickly. Strongly contested. | C | 8 | https://www.youtube.com/watch?v=_DKkVvOt6dk |
| CROCKFORD-039 | Use exceptions only for things that never happen; return all meaningful outcomes. | C | 4 | https://www.youtube.com/watch?v=NPB34lDZj3E |
| CROCKFORD-120 | Promises keep separate success and failure channels, resolve once, run handlers in a later turn. | C | 3 | https://www.youtube.com/watch?v=dkZFtimgAcM |
| CROCKFORD-130 | Handle failure by trying alternatives; send reports of true bugs to a human, not to a caller who cannot act. | - | 3 | https://www.youtube.com/watch?v=Bl7pZ9kbenI |
| CROCKFORD-024 | Use the DOM and plain JavaScript directly with at most a tiny helper; reverses his earlier library advice. | C | 6 | https://www.crockford.com/domjs.html |
| CROCKFORD-011 | Declare every name, prefer `const` then `let`, avoid `var`; declare-at-top was pre-ES6 and time-bound. | D | 12 | https://www.youtube.com/watch?v=Njn65eyRM0g |
| CROCKFORD-005 | In JavaScript put the opening brace at the end of the line. Language-specific style. | - | 5 | https://www.crockford.com/onjs/8.pptx |
| CROCKFORD-006 | Always write semicolons; never rely on automatic semicolon insertion. Style rule. | - | 12 | https://www.crockford.com/javascript/javascript.html |
