import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  notificationContent,
  type NotificationContentParams,
  type NotificationTemplateType,
} from "./notificationMessages";

/** The only writer of `notifications`: builds the copy and inserts an unread row. */
export async function notify(
  ctx: MutationCtx,
  args: {
    userId: Id<"users">;
    type: NotificationTemplateType;
    rentalId: Id<"rentals">;
    params: NotificationContentParams;
  },
): Promise<Id<"notifications">> {
  const { title, body } = notificationContent(args.type, args.params);
  return await ctx.db.insert("notifications", {
    userId: args.userId,
    type: args.type,
    rentalId: args.rentalId,
    title,
    body,
  });
}
