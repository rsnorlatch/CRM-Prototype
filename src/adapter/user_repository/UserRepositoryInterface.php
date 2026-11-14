<?php

namespace src\adapter\user_repository;

use src\entity\User;

require_once __DIR__ . "/../../../vendor/autoload.php";

interface UserRepositoryInterface {
    public function getAll();

    public function insert(User $user);

    public function getByUsername(string $username);
}