'use server'

import { redirect } from 'next/navigation'

import { assertFullSiteAction } from '@/lib/site-mode-guard'
import { signOutUser } from '@/lib/supabase/auth-server'

export async function signOutAction() {
  assertFullSiteAction()
  await signOutUser()
  redirect('/')
}
