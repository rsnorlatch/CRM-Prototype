<?php

namespace src\adapter\user_session;

use src\entity\User;

require_once __DIR__ . "/../../../vendor/autoload.php";

interface UserSessionInterface
{
    public function getCurrentUser();

    public function setCurrentUser(User $current_user);

    public function logout();
}

