import { Controller, Get } from "@nestjs/common";
import { CurrentAccountUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/decorators/current-user.decorator";
import { UsersService } from "./users.service";

@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get("me/stats")
  myStats(@CurrentAccountUser() user: AuthUser) {
    return this.users.stats(user.userId);
  }
}
