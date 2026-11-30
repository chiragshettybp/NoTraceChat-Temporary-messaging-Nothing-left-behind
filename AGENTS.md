# Architecture rules

- Keep closed visitor-chat navigation in `src/lib/visitor-navigation.ts` so the same-dashboard destination and history replacement are independently testable.