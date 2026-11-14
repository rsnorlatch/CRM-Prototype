<?php

namespace src\entity;

use DateTime;

require_once __DIR__ . "/../../vendor/autoload.php";

class Promotion
{
    public ?int $id;
    public string $name;
    public DateTime $start_date;
    public DateTime $end_date;

    public function __construct(string $name, DateTime $start_date, DateTime $end_date)
    {
        $this->id = null;

        $this->name = $name;
        $this->start_date = $start_date;
        $this->end_date = $end_date;
    }

    public function withId(int $id)
    {
        $this->id = $id;

        return $this;
    }
}
