import { ticket } from '@/lib/contracts'
import { handler } from '@/server/http'
import { settings } from '@/server/config'
import { speech } from '@/server/speech'

export const runtime = 'nodejs'
export const POST = handler(ticket, (input, signal) => speech(input, settings(), signal))
