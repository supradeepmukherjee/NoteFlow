"use server";

import prisma from "@/lib/db";

export async function getOwnedWorkspace(workspaceId: string, userId: string) {
    return prisma.workspace.findFirst({
        where: { id: workspaceId, userId },
        select: { id: true, title: true, createdAt: true },
    });
}