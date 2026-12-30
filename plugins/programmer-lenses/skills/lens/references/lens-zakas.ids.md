Lens zakas ids. Look up with `grep -n "ZAKAS-nnn"`; never read whole. Marks: C contested, D dated, S soft, K applied outside domain, T thin (n=1).

| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| ZAKAS-088 | Enforce conventions by analysing the syntax tree with lint rules, not by pattern-matching source text. | - | 5 | https://humanwhocodes.com/blog/2018/02/the-inception-of-eslint |
| ZAKAS-091 | Give each rule one setting: off, warning or error; errors fail the run, warnings do not; document every rule with examples. | - | 4 | https://humanwhocodes.com/blog/2013/07/16/introducing-eslint |
| ZAKAS-096 | Prefer an automatic fix to repeated nagging about a rule violation. | - | 3 | https://softwareengineeringdaily.com/wp-content/uploads/2024/09/SED1740-ESLint-Nicholas-Zakas.txt |
| ZAKAS-115 | Automate lint, tests, build and conventions, because nobody holds every convention in memory; encode good practice as guardrails. Tool names are dated. | D | 7 | https://www.youtube.com/watch?v=3MejbqcMC08 |
| ZAKAS-095 | Freeze a rule when feature complete; ship the rule with its tests and docs and check its speed before merge. | T | 1 | https://eslint.org/docs/latest/contribute/core-rules |
| ZAKAS-026 | Throw your own errors at predictable failure points, naming the function and the reason. | - | 4 | https://humanwhocodes.com/blog/2009/03/03/the-art-of-throwing-javascript-errors |
| ZAKAS-028 | Throw low, catch high, and never leave an empty catch block. | T | 1 | https://humanwhocodes.com/blog/2009/03/03/the-art-of-throwing-javascript-errors |
| ZAKAS-029 | Do not rethrow caught errors in debug mode; wrap and log only in production. A 2009 single-post position. | T | 1 | https://humanwhocodes.com/blog/2009/04/28/javascript-error-handling-anti-pattern |
| ZAKAS-024 | Only the application controller calls process.exit, ideally once; modules and utilities throw instead. | T | 1 | https://humanwhocodes.com/blog/2014/02/04/maintainable-node-js-javascript-avoid-process-exit |
| ZAKAS-027 | Throw only where errors would happen anyway: utilities and public APIs, not private functions called by known code. | S | 3 | https://humanwhocodes.com/blog/2009/03/03/the-art-of-throwing-javascript-errors |
| ZAKAS-009 | Comment purpose, usage, hard algorithms and anything that looks wrong but is intentional. | S | 3 | https://www.youtube.com/watch?v=pebHk8S5c6o |
| ZAKAS-010 | Mark intentional switch fall-through; agree a team rule that every case ends in break, return, throw or that marker. | T | 1 | https://humanwhocodes.com/blog/2009/12/15/writing-maintainable-code |
| ZAKAS-068 | Version every public API and treat it as a contract, output types included; communicate changes. | S,D,T | 1 | https://humanwhocodes.com/blog/2011/02/22/the-importance-of-being-versioned |
| ZAKAS-069 | Treat a change that could add warnings to many CI pipelines as breaking; ship breaking changes only in announced majors. | S,T | 1 | https://developerexperience.buzzsprout.com/1806381/episodes/10224229-sustaining-open-source-nicholas-zakas-eslint |
| ZAKAS-039 | adapted: Treat the stable interface modules depend on as permanent and spend the most design time on it. | D,K,T | 1 | https://www.youtube.com/watch?v=vXjVFPosQHw |
| ZAKAS-084 | adapted: When incremental features pile up, redesign the whole and remove the old mechanism once the new one supersedes it. | D,K | 3 | https://eslint.org/blog/2022/08/new-config-system-part-1/ |
| ZAKAS-103 | Be careful adding dependencies; treat odd dependency-swap pull requests as suspect. | T | 1 | https://www.youtube.com/watch?v=GbK9gy9c3rU |
| ZAKAS-111 | Judge an open-source dependency by licence, maintenance, docs, tests and whether its authors use it. | D,T | 1 | https://humanwhocodes.com/blog/2015/12/why-im-not-using-your-open-source-project |
| ZAKAS-043 | Know the layer beneath your library; learn the platform itself, not only the wrapper. | - | 2 | https://www.youtube.com/watch?v=isnWZFdTdvQ |
| ZAKAS-050 | Inventory the JavaScript you ship; libraries trade size for scale; measure ungzipped size. Figures are 2013. | D | 2 | https://www.youtube.com/watch?v=isnWZFdTdvQ |
| ZAKAS-147 | Split AI-assisted feature work into stages, each producing a Markdown file for the next. | S | 3 | https://humanwhocodes.com/blog/2025/06/persona-based-approach-ai-assisted-programming |
| ZAKAS-157 | Review generated code before it ships, and do not trust authentication code blindly. | S | 2 | https://www.youtube.com/watch?v=JpXUcXor9YU |
| ZAKAS-004 | A team shares one convention so teammates solve the same problem the same way; agreement matters more than which choice. | S | 6 | https://humanwhocodes.com/blog/2013/05/28/on-the-politics-cargo-culting-and-maintainability-of-javascript |
| ZAKAS-005 | Codify a rule if it holds about 99 percent of the time; it is a lane line, not a wall. | S,T | 1 | https://humanwhocodes.com/blog/2013/05/28/on-the-politics-cargo-culting-and-maintainability-of-javascript |
| ZAKAS-014 | Pick one style and apply it consistently; an opinionated auto-formatter ends the debate. | S | 4 | https://softwareengineeringdaily.com/2024/09/18/creating-eslint-with-nicholas-zakas/ |
| ZAKAS-015 | CSS padding shorthand: use one, two or four values. Niche and disputed by commenters. | C,D,T | 1 | https://humanwhocodes.com/blog/2009/12/15/writing-maintainable-code |
| ZAKAS-083 | Do it the right way even under deadline; durable value over delivery speed. His 2012 debt view accepts debt. | S | 2 | https://humanwhocodes.com/blog/2009/08/21/what-makes-a-great-software-engineer |
| ZAKAS-123 | Struggle with a hard problem for days before asking for help; later softened. | S,T | 1 | https://humanwhocodes.com/blog/2009/08/21/what-makes-a-great-software-engineer |
| ZAKAS-092 | Keep a linter on correctness and leave formatting to a formatter; deprecate gradually and hand off. | S,D | 3 | https://eslint.org/blog/2023/10/deprecating-formatting-rules/ |
| ZAKAS-093 | Keep the core small with many extension points; keep library-specific rules out of core. | S | 5 | https://humanwhocodes.com/blog/2016/02/reflections-on-eslints-success |
| ZAKAS-113 | Assume anything merged will be copied; police the repository and bless or ban repeated patterns. | S | 3 | https://humanwhocodes.com/blog/2015/05/14/the-bunny-theory-of-code |
| ZAKAS-094 | Customisability, not speed, is what makes a linter win. An unmeasured claim. | S | 2 | https://www.youtube.com/watch?v=m9Oo_hI4EjI |
| ZAKAS-052 | Treat client and server code sharing as nice to have. A 2013 opinion. | S,D,T | 1 | https://www.youtube.com/watch?v=isnWZFdTdvQ |
| ZAKAS-105 | Use a written RFC process for substantial or breaking changes, even contentious ones. | - | 4 | https://github.com/eslint/rfcs |
| ZAKAS-063 | ARIA supplies semantics; JavaScript must supply the behaviour. 2010 ARIA era. | D,T | 1 | https://www.youtube.com/watch?v=NiKrSQUnB7s |
| ZAKAS-066 | Links work without JavaScript; strip href only once script takes over. 2010 era. | D,T | 1 | https://www.youtube.com/watch?v=NiKrSQUnB7s |
| ZAKAS-020 | Avoid globals; use one namespace per product. Superseded by modules. | D | 3 | https://www.youtube.com/watch?v=pebHk8S5c6o |
| ZAKAS-044 | Pick tools by audience and scale; do not copy a competitor. A 2010 reply. | D,T | 1 | https://humanwhocodes.com/blog/2010/11/03/response-to-john-resigs-comments-about-yui |
| ZAKAS-001 | Maintainable code reduces to not being confusing; what counts as confusing is a team agreement. | T | 1 | https://humanwhocodes.com/blog/2009/12/15/writing-maintainable-code |
| ZAKAS-003 | Treat maintenance, not creation, as the default activity. | - | 3 | https://www.youtube.com/watch?v=pebHk8S5c6o |
