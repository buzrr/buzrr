import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export type UserStats = {
  quizzesCreated: number;
  gamesHosted: number;
  gamesPlayed: number;
  wins: number;
  winRate: number;
  avgScore: number;
  avgCorrectCount: number;
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async stats(userId: string): Promise<UserStats> {
    const [quizzesCreated, gamesHosted, entryAgg, wins] = await Promise.all([
      this.prisma.db.quiz.count({ where: { userId } }),
      this.prisma.db.gameResult.count({ where: { hostId: userId } }),
      this.prisma.db.gameResultEntry.aggregate({
        where: { userId },
        _count: { _all: true },
        _avg: { score: true, correctCount: true },
      }),
      this.prisma.db.gameResultEntry.count({ where: { userId, rank: 1 } }),
    ]);

    const gamesPlayed = entryAgg._count._all;
    return {
      quizzesCreated,
      gamesHosted,
      gamesPlayed,
      wins,
      winRate: gamesPlayed > 0 ? wins / gamesPlayed : 0,
      avgScore: Math.round(entryAgg._avg.score ?? 0),
      avgCorrectCount: Math.round((entryAgg._avg.correctCount ?? 0) * 10) / 10,
    };
  }
}
