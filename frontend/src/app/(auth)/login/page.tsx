import { LoginForm } from "./LoginForm"

/**
 * Server page shell: reading searchParams here (instead of
 * useSearchParams in the client form) keeps the sign-in form in
 * the SSR HTML. Before this split the route served only a loading
 * splash until hydration + the session check finished (audit E2),
 * which is the first screen every deep-link visitor met.
 */
export default function LoginPage({
  searchParams,
}: {
  searchParams: { next?: string | string[]; error?: string | string[] }
}) {
  const first = (value: string | string[] | undefined) =>
    Array.isArray(value) ? value[0] ?? null : value ?? null
  return <LoginForm nextParam={first(searchParams.next)} rawUrlError={first(searchParams.error)} />
}
