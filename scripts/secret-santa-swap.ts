/**
 * Échange ponctuel d'une attribution Secret Santa, sans révéler les paires.
 *
 * Cas d'usage : un participant (le « demandeur ») a tiré une personne à éviter
 * (ex. son ou sa partenaire). Le script échange son destinataire avec celui
 * d'un autre participant B, tiré au hasard parmi ceux qui :
 *   - n'ont pas encore ouvert leur cadeau (revealedAt = null) ;
 *   - ne sont ni le demandeur, ni la personne à éviter ;
 *   - ne sont pas le Secret Santa du demandeur (sinon il se tirerait lui-même).
 *
 * Après l'échange : demandeur → ancien destinataire de B, B → personne à éviter.
 * Le cadeau du demandeur est refermé (revealedAt = null) pour qu'il découvre le
 * nouveau nom via l'animation. Aucun nom n'est affiché par le script.
 *
 * Usage (dry-run par défaut, rien n'est écrit) :
 *   pnpm tsx scripts/secret-santa-swap.ts <email-demandeur> <email-a-eviter>
 * Pour appliquer :
 *   pnpm tsx scripts/secret-santa-swap.ts <email-demandeur> <email-a-eviter> --apply
 */
import { randomInt } from "crypto"
import { PrismaClient } from "@prisma/client"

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

  const requesterId = await findUserId(requesterEmail)
  const avoidId = await findUserId(avoidEmail)
  if (requesterId === avoidId) throw new Error("Les deux emails désignent la même personne")

  const assignments = await prisma.secretSantaAssignment.findMany({
    where: { editionId: edition.id },
    select: { id: true, giverId: true, receiverId: true, revealedAt: true },
  })
  if (assignments.length === 0) throw new Error("Aucun tirage pour l'édition active")

  const mine = assignments.find((a) => a.giverId === requesterId)
  if (!mine) throw new Error("Le demandeur n'a pas d'attribution")
  if (mine.receiverId !== avoidId) {
    throw new Error("Le demandeur n'a pas tiré la personne à éviter : rien à faire")
  }

  const mySanta = assignments.find((a) => a.receiverId === requesterId)
  const excluded = new Set([requesterId, avoidId, mySanta?.giverId])
  const candidates = assignments.filter((a) => a.revealedAt === null && !excluded.has(a.giverId))

  console.log(`🎁 ${assignments.length} attributions, ${candidates.length} échange(s) possible(s)`)
  if (candidates.length === 0) throw new Error("Aucun participant éligible pour l'échange")

  const other = candidates[randomInt(candidates.length)]
  const newReceiverId = other.receiverId

  // Garde-fous (redondants avec le filtre, mais on ne touche pas à la prod sans).
  if (newReceiverId === requesterId) throw new Error("Échange refusé : le demandeur se tirerait lui-même")
  if (newReceiverId === avoidId) throw new Error("Échange refusé : la personne à éviter resterait tirée")
  if (other.giverId === avoidId) throw new Error("Échange refusé : la personne à éviter se tirerait elle-même")

  if (!apply) {
    console.log("🔎 Dry-run : un participant éligible a été trouvé, rien n'a été modifié.")
    console.log("   Relance avec --apply pour effectuer l'échange.")
    return
  }

  await prisma.$transaction(async (tx) => {
    // Ordre imposé par @@unique([editionId, receiverId]) : on libère d'abord
    // la personne à éviter, on la donne à B, puis on recrée la ligne du demandeur.
    await tx.secretSantaAssignment.delete({ where: { id: mine.id } })
    await tx.secretSantaAssignment.update({
      where: { id: other.id },
      data: { receiverId: avoidId },
    })
    await tx.secretSantaAssignment.create({
      data: { editionId: edition.id, giverId: requesterId, receiverId: newReceiverId, revealedAt: null },
    })

    // Vérification finale avant commit : même nombre de lignes, personne ne
    // s'offre à soi-même, le demandeur n'a plus la personne à éviter.
    const after = await tx.secretSantaAssignment.findMany({
      where: { editionId: edition.id },
      select: { giverId: true, receiverId: true },
    })
    if (after.length !== assignments.length) throw new Error("Nombre d'attributions modifié, annulation")
    if (after.some((a) => a.giverId === a.receiverId)) throw new Error("Auto-attribution détectée, annulation")
    if (after.some((a) => a.giverId === requesterId && a.receiverId === avoidId)) {
      throw new Error("Le demandeur a toujours la personne à éviter, annulation")
    }
  })

  console.log("✅ Échange effectué. Ton cadeau est refermé : ouvre-le à nouveau pour découvrir ton destinataire.")
}

main()
  .catch((error) => {
    console.error("🚨", error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
