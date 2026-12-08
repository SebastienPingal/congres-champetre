// ⚠ TEMPORAIRE : route à usage unique pour échanger l'attribution Secret Santa
// de l'admin connecté. À supprimer (avec /admin/secret-santa-swap) après usage.
import { NextResponse } from "next/server"
import { z } from "zod"
import { requireAdmin } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { getActiveEdition, NoActiveEditionError } from "@/lib/edition"
import { SecretSantaSwapError, swapSecretSantaAssignment } from "@/lib/secret-santa-swap"

export const dynamic = "force-dynamic"

const payloadSchema = z.object({
  avoidEmail: z.string().trim().min(1),
  apply: z.boolean(),
})

export async function POST(request: Request) {
  try {
    const { user, error } = await requireAdmin()
    if (error) return error

    const parsed = payloadSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: "⚠️ Requête invalide" }, { status: 400 })
    const { avoidEmail, apply } = parsed.data

    const avoid = await prisma.user.findFirst({
      where: { email: { equals: avoidEmail, mode: "insensitive" } },
      select: { id: true },
    })
    if (!avoid) return NextResponse.json({ error: "⚠️ Aucun utilisateur avec cet email" }, { status: 404 })

    const edition = await getActiveEdition()
    const result = await swapSecretSantaAssignment(prisma, {
      editionId: edition.id,
      requesterId: user.id,
      avoidId: avoid.id,
      apply,
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof SecretSantaSwapError) {
      return NextResponse.json({ error: `⚠️ ${error.message}` }, { status: 409 })
    }
    if (error instanceof NoActiveEditionError) {
      return NextResponse.json({ error: "Aucune édition active" }, { status: 503 })
    }
    console.error("🚨 Erreur lors de l'échange Secret Santa:", error)
    return NextResponse.json({ error: "❌ Erreur lors de l'échange Secret Santa" }, { status: 500 })
  }
}
