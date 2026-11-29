import { Bot } from "grammy";
import { Env } from "./types";

export function createBot(env: Env) {
  return new Bot(env.BOT_TOKEN);
}