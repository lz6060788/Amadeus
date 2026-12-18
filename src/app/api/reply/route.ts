import { chatInput } from '@/lib/contracts'
import { handler } from '@/server/http'
import { settings } from '@/server/config'
import { reply } from '@/server/conversation'

export const runtime = 'nodejs'
export const POST = handler(chatInput, (input, signal) => reply(input, settings(), signal))
