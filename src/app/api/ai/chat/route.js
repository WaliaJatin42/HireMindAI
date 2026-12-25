import { z } from "zod";
import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import {
  ASSISTANT_TOOLS,
  composeAssistantReply,
  selectToolsForPrompt,
} from "@/lib/ai/assistant-tools";
import { PERMISSIONS } from "@/lib/permissions";

const chatMessageSchema = z.object({
  conversationId: z.string().min(1).optional(),
  message: z.string().trim().min(1).max(2000),
});

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.ORG_READ, request.headers);
    const url = new URL(request.url);
    const conversationId = url.searchParams.get("conversationId");

    if (conversationId) {
      const conversation = await db.aiConversation.findFirst({
        where: {
          id: conversationId,
          organizationId: actor.organizationId,
          userId: actor.userId,
        },
        include: {
          messages: { orderBy: { createdAt: "asc" } },
        },
      });
      if (!conversation) {
        throw new AppError("NOT_FOUND", "Conversation not found.", 404);
      }
      return apiSuccess({ conversation }, 200, requestId);
    }

    const conversations = await db.aiConversation.findMany({
      where: {
        organizationId: actor.organizationId,
        userId: actor.userId,
      },
      orderBy: { updatedAt: "desc" },
      take: 20,
      include: {
        messages: { orderBy: { createdAt: "asc" }, take: 50 },
      },
    });

    return apiSuccess({ conversations }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.ORG_READ, request.headers);
    const body = chatMessageSchema.parse(await request.json());

    let conversation;
    if (body.conversationId) {
      conversation = await db.aiConversation.findFirst({
        where: {
          id: body.conversationId,
          organizationId: actor.organizationId,
          userId: actor.userId,
        },
      });
      if (!conversation) {
        throw new AppError("NOT_FOUND", "Conversation not found.", 404);
      }
    } else {
      conversation = await db.aiConversation.create({
        data: {
          organizationId: actor.organizationId,
          userId: actor.userId,
          title: body.message.slice(0, 60),
        },
      });
    }

    await db.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: "user",
        content: body.message,
      },
    });

    // Execute only approved, permission-checked tools (NEVER model-generated SQL).
    const plannedCalls = selectToolsForPrompt(body.message);
    const toolResults = [];
    for (const call of plannedCalls) {
      const toolDef = ASSISTANT_TOOLS[call.tool];
      if (!toolDef) continue;
      try {
        const result = await toolDef.execute({
          actor,
          prismaClient: db,
          input: call.input,
        });
        toolResults.push({ tool: call.tool, input: call.input, result });
      } catch (err) {
        toolResults.push({
          tool: call.tool,
          input: call.input,
          error: err instanceof AppError ? err.message : "Tool execution failed.",
        });
      }
    }

    const replyText = composeAssistantReply(toolResults);

    const assistantMessage = await db.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: "assistant",
        content: replyText,
        toolCalls: toolResults,
      },
    });

    await db.aiConversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    const updatedConversation = await db.aiConversation.findUnique({
      where: { id: conversation.id },
      include: { messages: { orderBy: { createdAt: "asc" } } },
    });

    return apiSuccess(
      {
        conversation: updatedConversation,
        reply: assistantMessage,
        toolsUsed: toolResults,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
