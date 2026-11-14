<?php

namespace src\adapter\promotion_repository;

use src\entity\Promotion;
use Exception;

require_once __DIR__ . "/../../../vendor/autoload.php";

class FakePromotionRepository
{
    /** @var Promotion[] $promotion*/
    private array $promotion = [];

    public function insert(Promotion $promotion): void
    {
        if ($promotion->id == null) {
            $promotion->id = count($this->promotion) + 1;
        }

        array_push($this->promotion, $promotion);
    }

    public function getAll(): array
    {
        return $this->promotion;
    }

    public function getById(int $id)
    {
        $filtered = array_filter($this->promotion, function (Promotion $promotion) use ($id) {
            return $promotion->id == $id;
        });

        return $filtered[0];
    }

    public function delete(int $id)
    {
        $without = array_filter($this->promotion, function (Promotion $value) use ($id) {
            return $value->id != $id;
        });

        $this->promotion = $without;
    }

    public function update(Promotion $new_promotion)
    {
        if ($new_promotion->id == null) {
            throw new Exception("id not set");
        }

        for ($i = 0; $i <= count($this->promotion); $i++) {
            if ($this->promotion[$i]->id == $new_promotion->id) {
                $this->promotion[$i] = $new_promotion;
                break;
            }
        }
    }
}
