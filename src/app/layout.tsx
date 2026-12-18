import type { Metadata, Viewport } from 'next'
import './globals.css'
export const metadata: Metadata = {
  title: 'Amadeus · 牧濑红莉栖',
  description: '未来道具研究所 · 日语语音与中文对话',
}
export const viewport: Viewport = { themeColor: '#19171a', viewportFit: 'cover' }
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
