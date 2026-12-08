"use client"

// ⚠ TEMPORAIRE : page à usage unique pour échanger l'attribution Secret Santa
// de l'admin connecté. À supprimer (avec /api/admin/secret-santa/swap) après usage.
import { useState } from "react"
import Link from "next/link"
import { useSession } from "next-auth/react"
import type { User } from "next-auth"
import { Navbar } from "@/components/navbar"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

type SwapResponse = { applied: boolean; total: number; eligibleCount: number }

export default function AdminSecretSantaSwapPage() {
  const { data: session, status } = useSession()
  const [avoidEmail, setAvoidEmail] = useState("")
  const [check, setCheck] = useState<SwapResponse | null>(null)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

  const isAdmin = (session?.user as User | undefined)?.role === "ADMIN"

  const callSwap = async (apply: boolean) => {
    setError(null)
    setIsLoading(true)
    try {
      const response = await fetch("/api/admin/secret-santa/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avoidEmail, apply }),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(data.error ?? "❌ Erreur inattendue")
        return
      }
      if (apply) setDone(true)
      else setCheck(data)
    } catch {
      setError("❌ Erreur réseau")
    } finally {
      setIsLoading(false)
    }
  }

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>⏳ Chargement...</p>
      </div>
    )
  }

  if (!session || !isAdmin) {
    return (
      <div className="min-h-screen">
        <Navbar />
        <div className="container mx-auto px-4 py-8">
          <Card>
            <CardHeader>
              <CardTitle>Accès refusé</CardTitle>
              <CardDescription>Cette page est réservée aux administrateurs.</CardDescription>
            </CardHeader>
          </Card>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <Navbar />
      <div className="container mx-auto px-4 py-8 flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Échanger mon Secret Santa</CardTitle>
            <CardDescription>
              Échange ta personne tirée avec celle d&apos;un participant qui n&apos;a pas encore ouvert son
              cadeau, choisi au hasard. Aucun nom n&apos;est affiché : ton cadeau sera refermé, ouvre-le à
              nouveau pour découvrir ton nouveau destinataire.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {done ? (
              <p>
                ✅ Échange effectué.{" "}
                <Link href="/secret-santa" className="underline">
                  Ouvrir mon cadeau
                </Link>
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="avoid-email">Email de la personne tirée à échanger</Label>
                  <Input
                    id="avoid-email"
                    type="email"
                    value={avoidEmail}
                    onChange={(e) => {
                      setAvoidEmail(e.target.value)
                      setCheck(null)
                    }}
                  />
                </div>

                {check && (
                  <p>
                    🔎 {check.eligibleCount} participant(s) éligible(s) sur {check.total}. Rien n&apos;a encore été
                    modifié.
                  </p>
                )}

                {error && <p className="text-destructive">{error}</p>}

                <div className="flex gap-2">
                  <Button variant="outline" disabled={!avoidEmail || isLoading} onClick={() => callSwap(false)}>
                    1. Vérifier
                  </Button>
                  <Button disabled={!check || isLoading} onClick={() => callSwap(true)}>
                    2. Échanger
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
