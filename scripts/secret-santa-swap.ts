/**
 * Échange ponctuel d'une attribution Secret Santa, sans révéler les paires.
 * Logique et règles : `src/lib/secret-santa-swap.ts`.
 *
 * Usage (dry-run par défaut, rien n'est écrit) :
 *   pnpm tsx scripts/secret-santa-swap.ts <email-demandeur> <email-a-eviter>
 * Pour appliquer :
 *   pnpm tsx scripts/secret-santa-swap.ts <email-demandeur> <email-a-eviter> --apply
 */
import { PrismaClient } from "@prisma/client"
import { swapSecretSantaAssignment } from "../src/lib/secret-santa-swap"

const prisma = new PrismaClient()

async function findUserId(email: string): Promise<string> {
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  })
  if (!user) throw new Error(`Aucun utilisateur avec l'email ${email}`)
  return user.id
}

async function main() {
  const args = process.argv.slice(2)
  const apply = args.includes("--apply")
  const [requesterEmail, avoidEmail] = args.filter((a) => !a.startsWith("--"))
  if (!requesterEmail || !avoidEmail) {
    throw new Error("Usage : tsx scripts/secret-santa-swap.ts <email-demandeur> <email-a-eviter> [--apply]")
  }

  const edition = await prisma.edition.findFirst({ where: { isActive: true }, select: { id: true } })
  if (!edition) throw new Error("Aucune édition active")

  const result = await swapSecretSantaAssignment(prisma, {
    editionId: edition.id,
    requesterId: await findUserId(requesterEmail),
    avoidId: await findUserId(avoidEmail),
    apply,
  })

  console.log(`🎁 ${result.total} attributions, ${result.eligibleCount} échange(s) possible(s)`)
  if (result.applied) {
    console.log("✅ Échange effectué. Ton cadeau est refermé : ouvre-le à nouveau pour découvrir ton destinataire.")
  } else {
    console.log("🔎 Dry-run : rien n'a été modifié. Relance avec --apply pour effectuer l'échange.")
  }
}

main()
  .catch((error) => {
    console.error("🚨", error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
