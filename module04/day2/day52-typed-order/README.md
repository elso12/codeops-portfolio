# Day 52 - Typing the Addis Eats Order

In-class exercise for the Node.js + Nest.js track. Model Addis Eats orders in `order.ts` using strict TypeScript without `any`.

## Run

```sh
tsc --watch order.ts
```

## Acceptance Criteria

1. tsc reports zero errors with strict on
2. no `any` anywhere in the file
3. every ETB amount goes through one helper
4. adding a status breaks the build at exactly one line
5. pushed to GitHub before the end of the session

## Choices

Delivery is free at 500 ETB and above (`>=`, following the slide 21 code). All money values are stored in integer santim and formatted through `formatEtb`.
