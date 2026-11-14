<?php
namespace src\adapter\user_session;

use src\adapter\user_session\UserSessionInterface;
use src\entity\User;

require_once __DIR__ . "/../../../vendor/autoload.php";

class FakeUserSession implements UserSessionInterface {
    private ?User $current_user;

    public function __construct()
    {
        $this->current_user = null;
    }

    public function getCurrentUser(): ?User {
        return $this->current_user;
    }

    public function setCurrentUser(User $current_user): void {
        $this->current_user = $current_user;
    }

    public function logout(): void {
        $this->current_user = null;
    }
}
