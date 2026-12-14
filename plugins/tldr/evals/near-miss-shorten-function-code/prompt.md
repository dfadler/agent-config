---
tags: [tldr, trigger-boundary, "pair:reference-doc-has-no-decision"]
max_turns: 12
allowed_tools: [Skill]
---

This function is way too long. Shorten it to a few lines without changing behavior:

```js
function total(cart) {
  let sum = 0;
  for (let i = 0; i < cart.length; i++) {
    const item = cart[i];
    sum = sum + item.price * item.qty;
  }
  return sum;
}
```
