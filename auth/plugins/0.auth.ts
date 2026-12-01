import type { AuthSession } from '~~/auth/server/utils/session'

export default defineNuxtPlugin(async (nuxtApp) => {
  // Skip on error pages
  if (nuxtApp.payload.error) {
    return {}
  }

  const { data: session, refresh: updateSession } = await useFetch<AuthSession>(
    '/api/auth/session' as string,
    { credentials: 'include' }
  )

  const loggedIn = computed(() => !!session.value?.email)
  const fallbackUrl = computed(() =>
    session.value?.plan === 'free' || session.value?.plan === 'lite'
      ? '/offline'
      : '/erp/billing'
  )

  const redirectTo = useState<string>('redirectTo', () => '/erp/billing')

  // Apply auth and plan redirects before SSR and on client navigation.
  addRouteMiddleware(
    'auth',
    (to) => {
      const plan = session.value?.plan

      if (loggedIn.value && ['/', '/login', '/register'].includes(to.path)) {
        return fallbackUrl.value
      }

      if (
        loggedIn.value &&
        to.path.startsWith('/erp/billing') &&
        (plan === 'free' || plan === 'lite')
      ) {
        return '/offline'
      }
      if (
        loggedIn.value &&
        to.path.startsWith('/offline') &&
        plan === 'pro'
      ) {
        return '/erp/billing'
      }

      if (to.meta.auth && !loggedIn.value) {
        redirectTo.value = to.path
        return '/'
      }
    },
    { global: true }
  )


  if (process.client) {
    // React to login/logout after the initial navigation.
    const route = useRoute()
    watch(loggedIn, async (isLoggedIn) => {
      if (!isLoggedIn && route.meta.auth) {
        redirectTo.value = route.path
        await navigateTo('/')
      } else if (
        isLoggedIn &&
        ['/', '/login', '/register'].includes(route.path)
      ) {
        await navigateTo(route.path === '/' ? fallbackUrl.value : redirectTo.value || fallbackUrl.value)
      }
    })
  }

  return {
    provide: {
      auth: {
        session,
        loggedIn,
        updateSession,
      },
    },
  }
})
