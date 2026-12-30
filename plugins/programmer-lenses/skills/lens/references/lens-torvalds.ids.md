Ids for lens torvalds. Read only by `grep -n "TORVALDS-nnn"`; marks: C contested, D dated, K kernel rule applied outside its domain, P project document not his, T one source. n = distinct sources in the corpus.

| id | paraphrase | mark | n | source URL |
|---|---|---|---|---|
| TORVALDS-076 | adapted: a change that breaks users is a bug, whatever its internal merit; keep callers working | K | 5 | https://lkml.iu.edu/hypermail/linux/kernel/0512.3/0985.html |
| TORVALDS-080 | interfaces are hard to remove, so add user-visible ones with great caution | - | 4 | https://www.cs.utexas.edu/~witchel/S25-380L/papers/linus99opensources.html |
| TORVALDS-036 | adapted: keep the interface compatible with what users expect; offer new things as supersets (1997 thesis) | K, D, T | 1 | https://www.cs.helsinki.fi/petri/index_files/linus.pdf |
| TORVALDS-077 | keep old interface versions alongside new ones; deprecate with a long warning and migration help | D, T | 1 | https://lkml.iu.edu/hypermail/linux/kernel/0512.3/0985.html |
| TORVALDS-050 | small pieces that never break the build, so any patch can be bisected (the one-change and moves-versus-edits rules are not his) | - | 3 | https://docs.kernel.org/process/submitting-patches.html |
| TORVALDS-056 | read the code before changing it; start with small fixes | - | 4 | https://github.com/torvalds/linux/blob/master/Documentation/process/howto.rst |
| TORVALDS-055 | commit messages explain why; almost as important as the code | - | 4 | https://www.youtube.com/watch?v=H8Gd9t7FQqI |
| TORVALDS-061 | do not merge blind; understand the change at a high level, and a good explanation shows where to look | - | 2 | https://www.youtube.com/watch?v=kRHqRWINWFQ |
| TORVALDS-049 | describe the problem and impact before the fix (project document, authorship unconfirmed) | P | 2 | https://docs.kernel.org/process/submitting-patches.html |
| TORVALDS-011 | read the diffstat after a merge; build and test before publishing | - | 6 | https://www.youtube.com/watch?v=4XpnKHJAok8 |
| TORVALDS-103 | trust scales through a hierarchy of people you know; pull along the chain | - | 9 | https://singjupost.com/linus-torvalds-on-git-at-google-tech-talk-conference-full-transcript/ |
| TORVALDS-026 | resist feature creep; fix root causes instead of masking bugs | - | 3 | https://www.robertgaskins.com/files/linus-interview-by-matt-welsh-lee-gomes-adam-goodman-linux-mag-15-may-1999.htm |
| TORVALDS-160 | AI patches are fine for simple cases but often band-aids that leave the bug lurking | D, T | 1 | https://www.youtube.com/watch?v=InvaowP8XH8 |
| TORVALDS-079 | stay stable; if something breaks for a user, revert | - | 2 | https://www.youtube.com/watch?v=5vPAHS11fq4 |
| TORVALDS-054 | justify a change by deleted code and measured gains, not deadlines (project document, authorship unconfirmed) | P | 2 | https://github.com/torvalds/linux/blob/master/Documentation/process/howto.rst |
| TORVALDS-051 | reorder history so reviewers see the clean solution (project document, authorship unconfirmed) | P, T | 1 | https://github.com/torvalds/linux/blob/master/Documentation/process/howto.rst |
| TORVALDS-078 | a bug that people rely on is a feature; preserve old behaviour | T | 1 | https://www.youtube.com/watch?v=RnCY1nRF_C8 |
| TORVALDS-081 | do not remove old code merely to tidy; legacy code that looks finished can gain users | T | 1 | https://www.youtube.com/watch?v=_-UnhWJjGJk |
| TORVALDS-082 | track upstream instead of freezing on an old version | T | 1 | https://www.youtube.com/watch?v=mZh-rOR3Zqc |
| TORVALDS-083 | keep user-visible behaviour stable across upgrades | - | 2 | https://linux.slashdot.org/story/15/06/30/0058243/interviews-linus-torvalds-answers-your-question |
| TORVALDS-084 | give narrow interfaces more leeway; downstream maintainer pain is the gauge | T | 1 | https://lkml.iu.edu/hypermail/linux/kernel/0512.3/0985.html |
| TORVALDS-010 | rewrite a private patch queue; never rewrite a tree others pull from | - | 2 | https://lwn.net/Articles/283376/ |
| TORVALDS-052 | make each posted version self-contained; answer every comment (project document, authorship unconfirmed) | P | 3 | https://docs.kernel.org/process/submitting-patches.html |
| TORVALDS-060 | document new user-visible interfaces; default new options off (project document, authorship unconfirmed) | P, T | 1 | https://docs.kernel.org/process/submit-checklist.html |
| TORVALDS-062 | hold non-critical fixes late in a cycle | T | 1 | https://www.youtube.com/watch?v=kRHqRWINWFQ |
| TORVALDS-063 | make zero warnings a team-wide rule | T | 1 | https://www.youtube.com/watch?v=7YXKh2M7eV0 |
| TORVALDS-065 | match workflow formality to patch volume | T | 1 | https://lwn.net/Articles/283376/ |
| TORVALDS-066 | route bug reports and fixes to the right owner; commit directly only when trivial | - | 2 | https://www.youtube.com/watch?v=ugPgEn6Yg8M |
| TORVALDS-019 | remove special cases by changing the model so the edge case becomes the normal case | C | 4 | https://meta.slashdot.org/story/12/10/11/0030249 |
| TORVALDS-021 | software develops by evolution, not intelligent design; many small experiments beat an upfront plan | - | 8 | https://www.youtube.com/watch?v=WVTWCPoUt8w |
| TORVALDS-022 | prototype, throw away, retry; document afterwards | T | 1 | https://www.youtube.com/watch?v=WVTWCPoUt8w |
| TORVALDS-027 | merge what a real user needs, but allow surprises | - | 3 | https://www.youtube.com/watch?v=5vPAHS11fq4 |
| TORVALDS-028 | accept ugly isolated drivers; insist on a clean core | T | 1 | https://www.youtube.com/watch?v=1giMBbPJKhk |
| TORVALDS-029 | redesign core code considered finished when workloads change | T | 1 | https://www.youtube.com/watch?v=8myENKt8bD0 |
| TORVALDS-031 | get the algorithm right first, then micro-optimise | - | 5 | https://www.youtube.com/watch?v=jjRAKuis7T8 |
| TORVALDS-033 | adapted: keep interface structs free of types whose size differs between platforms | K, T | 1 | https://www.youtube.com/watch?v=RnCY1nRF_C8 |
| TORVALDS-097 | boring is the goal; releases should be reliable and unexciting | - | 9 | https://www.youtube.com/watch?v=sLimmpZWRNI |
| TORVALDS-101 | ship performance and cleanliness gains with no new interface | - | 2 | https://www.youtube.com/watch?v=5vPAHS11fq4 |
| TORVALDS-165 | execution and attention to detail over vision | - | 9 | https://spectrum.ieee.org/computing/software/linux-at-25-qa-with-linus-torvalds |
| TORVALDS-166 | aim one or two releases ahead; keep goalposts weeks to months away, no long-term plan | - | 11 | https://computing.co.uk/interview/2230892/linus-torvalds-interview-from-vic20-to-raspberry-pi |
