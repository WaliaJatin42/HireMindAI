# Feature Modules

Each domain feature lives in its own folder under `src/features/<feature>`:

```text
src/features/<feature>/
  components/   # UI components scoped to this feature (.jsx)
  actions/      # Server Actions (mutations)
  queries/      # Server-side data fetching helpers
  schemas/      # Zod validation schemas shared by forms & APIs
  services/     # Domain business logic / external integrations
  index.js      # Public barrel exports
```

Starter feature directories:
- `auth`
- `jobs`
- `candidates`
- `resumes`
- `interviews`
- `billing`
