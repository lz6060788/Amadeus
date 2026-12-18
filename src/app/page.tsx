import { connection } from 'next/server'
import { Conversation } from '@/components/Conversation'
import { settings, publicStatus } from '@/server/config'

export default async function Home() {
  await connection()
  return <Conversation status={publicStatus(settings())} />
}
